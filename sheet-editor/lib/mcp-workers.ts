import type { SupabaseClient } from "@supabase/supabase-js";

import { McpItemError } from "./mcp-items";
import { supabaseAdmin } from "./supabase-admin";

/**
 * Read-only MCP access to the step-5 tables (prompts, workers, runs).
 *
 * There are deliberately no write tools here: creating prompt versions,
 * activating workers and logging runs happens through the sync/admin
 * script or the builder, and only Lennart approves a prompt. Concept
 * workers are data only; nothing in this module runs them.
 *
 * The generated Database types do not include these tables yet (the
 * migration in supabase/migrations/20261226200000_prompts_workers_runs_links.sql
 * has to be applied first), so the client is used untyped here. Regenerate
 * database.types.ts after applying the migration and drop the cast.
 */

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const WORKER_ID = /^[A-Za-z]-\d{2}$/;
const PROMPT_ID = /^[a-z0-9][a-z0-9-]{2,127}$/;

export const WORKER_STATUSES = ["concept", "active", "paused", "stopped"] as const;
export const WORKER_KINDS = ["built_in", "configured", "concept_squad"] as const;
export const RUN_STATUSES = ["running", "ok", "error", "waiting_approval"] as const;

const WORKER_SELECT =
  "id, name, kind, source, mandate, prompt_id, schedule, tools, boundaries, status, dossier_ref, stop_condition, created_at, updated_at";
const PROMPT_SELECT =
  "id, name, version, purpose, template, input_schema, output_schema, model_hint, status, approved_by, approved_at, checksum, created_at, updated_at";
const RUN_SELECT =
  "id, worker_id, prompt_id, model, started_at, finished_at, status, input_refs, output_summary, output_ref, approved, approved_by, error";

function db(): SupabaseClient {
  return supabaseAdmin() as unknown as SupabaseClient;
}

export function parseLimit(limit: unknown, fallback = DEFAULT_LIMIT): number {
  if (limit == null || limit === "") return fallback;
  const n = typeof limit === "number" ? limit : Number(limit);
  if (!Number.isFinite(n) || n < 1) throw new McpItemError("limit must be a positive number.");
  return Math.min(Math.floor(n), MAX_LIMIT);
}

export function parseWorkerId(value: string): string {
  const id = value.trim();
  if (!WORKER_ID.test(id)) throw new McpItemError("Invalid worker id.", 400);
  return id;
}

export function parsePromptId(value: string): string {
  const id = value.trim();
  if (!PROMPT_ID.test(id)) throw new McpItemError("Invalid prompt id.", 400);
  return id;
}

function parseEnum<T extends readonly string[]>(
  value: string | undefined,
  allowed: T,
  field: string,
): T[number] | undefined {
  if (!value?.trim()) return undefined;
  const v = value.trim();
  if (!(allowed as readonly string[]).includes(v)) {
    throw new McpItemError(`${field} must be one of: ${allowed.join(", ")}.`, 400);
  }
  return v as T[number];
}

export type ListWorkersFilters = {
  status?: string;
  kind?: string;
};

export async function listWorkers(filters: ListWorkersFilters, limitInput?: unknown) {
  const status = parseEnum(filters.status, WORKER_STATUSES, "status");
  const kind = parseEnum(filters.kind, WORKER_KINDS, "kind");
  const limit = parseLimit(limitInput);

  let query = db().from("workers").select(WORKER_SELECT);
  if (status) query = query.eq("status", status);
  if (kind) query = query.eq("kind", kind);

  const { data, error } = await query.order("id", { ascending: true }).limit(limit);
  if (error) throw new McpItemError("Could not list workers.", 502);

  const workers = data ?? [];
  return { workers, count: workers.length };
}

export async function getWorker(workerIdInput: string, runsLimitInput?: unknown) {
  const workerId = parseWorkerId(workerIdInput);
  const runsLimit = parseLimit(runsLimitInput, 10);
  const supabase = db();

  const { data: worker, error } = await supabase
    .from("workers")
    .select(WORKER_SELECT)
    .eq("id", workerId)
    .maybeSingle();
  if (error) throw new McpItemError("Could not load worker.", 502);
  if (!worker) throw new McpItemError("Worker not found.", 404);

  const { data: runs, error: runsError } = await supabase
    .from("runs")
    .select(RUN_SELECT)
    .eq("worker_id", workerId)
    .order("started_at", { ascending: false })
    .limit(runsLimit);
  if (runsError) throw new McpItemError("Could not load worker runs.", 502);

  return { worker, recent_runs: runs ?? [] };
}

export type SearchPromptsFilters = {
  query?: string;
  name?: string;
};

/**
 * Only approved prompt versions are ever returned. Draft and deprecated
 * versions stay invisible through MCP until Lennart approves them.
 */
export async function searchPrompts(filters: SearchPromptsFilters, limitInput?: unknown) {
  const limit = parseLimit(limitInput);
  let query = db().from("prompts").select(PROMPT_SELECT).eq("status", "approved");

  const name = filters.name?.trim();
  if (name) query = query.eq("name", name);

  const queryText = filters.query?.trim();
  if (queryText) {
    const escaped = queryText.replace(/[%_,()]/g, "\\$&");
    query = query.or(
      `name.ilike.%${escaped}%,purpose.ilike.%${escaped}%,template.ilike.%${escaped}%`,
    );
  }

  const { data, error } = await query
    .order("name", { ascending: true })
    .order("version", { ascending: false })
    .limit(limit);
  if (error) throw new McpItemError("Could not search prompts.", 502);

  const prompts = data ?? [];
  return { prompts, count: prompts.length };
}

export async function getPrompt(promptIdInput: string) {
  const promptId = parsePromptId(promptIdInput);
  const { data, error } = await db()
    .from("prompts")
    .select(PROMPT_SELECT)
    .eq("id", promptId)
    .eq("status", "approved")
    .maybeSingle();
  if (error) throw new McpItemError("Could not load prompt.", 502);
  // Draft/deprecated versions are reported the same as missing ones:
  // only approved prompts exist as far as MCP clients are concerned.
  if (!data) throw new McpItemError("Approved prompt not found.", 404);
  return { prompt: data };
}

export type ListRunsFilters = {
  worker_id?: string;
  status?: string;
};

export async function listRuns(filters: ListRunsFilters, limitInput?: unknown) {
  const status = parseEnum(filters.status, RUN_STATUSES, "status");
  const limit = parseLimit(limitInput);

  let query = db().from("runs").select(RUN_SELECT);
  if (filters.worker_id?.trim()) query = query.eq("worker_id", parseWorkerId(filters.worker_id));
  if (status) query = query.eq("status", status);

  const { data, error } = await query.order("started_at", { ascending: false }).limit(limit);
  if (error) throw new McpItemError("Could not list runs.", 502);

  const runs = data ?? [];
  return { runs, count: runs.length };
}
