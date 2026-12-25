import { McpItemError, parseFileId } from "./mcp-items";
import { supabaseAdmin } from "./supabase-admin";

export const DOCS_BUCKET = "boldwool-docs";
export const DOC_INLINE_CHAR_LIMIT = 80_000;
const SIGNED_URL_TTL_SEC = 3600;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 60;
const FACET_TTL_MS = 10 * 60 * 1000;

export type DocSearchFilters = {
  query?: string;
  topic?: string;
  usage_status?: string;
};

export type SafeDoc = {
  file_id: string;
  name: string;
  summary: string;
  topic: string;
  tags: string;
  usage_status: string;
  modified_date: string;
  word_count: number;
  drive_url: string;
};

export type SafeDocDetail = SafeDoc & {
  markdown: string | null;
  markdown_url: string | null;
  truncated: boolean;
  inline_char_limit: number;
};

type DocRow = {
  file_id: string;
  name: string | null;
  summary: string | null;
  topic: string | null;
  tags: string | null;
  usage_status: string | null;
  modified_date: string | null;
  url: string | null;
  storage_path: string | null;
  content: string | null;
  word_count: number | null;
  deleted: boolean | null;
};

const LIST_SELECT =
  "file_id, name, summary, topic, tags, usage_status, modified_date, url, storage_path, word_count, deleted";
const DETAIL_SELECT = `${LIST_SELECT}, content`;

function text(value: string | null | undefined): string {
  return value ?? "";
}

function driveUrl(row: DocRow): string {
  const stored = text(row.url).trim();
  if (/^https?:\/\//i.test(stored)) return stored;
  return `https://drive.google.com/file/d/${row.file_id}/view`;
}

function safeDoc(row: DocRow): SafeDoc {
  return {
    file_id: row.file_id,
    name: text(row.name),
    summary: text(row.summary),
    topic: text(row.topic),
    tags: text(row.tags),
    usage_status: text(row.usage_status),
    modified_date: text(row.modified_date),
    word_count: row.word_count ?? 0,
    drive_url: driveUrl(row),
  };
}

function visible(row: DocRow | null): row is DocRow {
  return Boolean(row) && row!.deleted !== true && text(row!.usage_status) !== "private";
}

function parseLimit(limit: unknown): number {
  if (limit == null || limit === "") return DEFAULT_LIMIT;
  const n = typeof limit === "number" ? limit : Number(limit);
  if (!Number.isFinite(n) || n < 1) throw new McpItemError("limit must be a positive number.");
  return Math.min(Math.floor(n), MAX_LIMIT);
}

function encodeCursor(modifiedDate: string, fileId: string): string {
  return Buffer.from(JSON.stringify({ modified_date: modifiedDate, file_id: fileId }), "utf8").toString("base64url");
}

function decodeCursor(cursor: string | undefined): { modified_date: string; file_id: string } | null {
  if (!cursor?.trim()) return null;
  try {
    const parsed = JSON.parse(Buffer.from(cursor.trim(), "base64url").toString("utf8")) as {
      modified_date?: unknown;
      file_id?: unknown;
    };
    const modified_date = String(parsed.modified_date ?? "");
    const file_id = String(parsed.file_id ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(modified_date) || !/^[A-Za-z0-9_-]{10,128}$/.test(file_id)) {
      throw new Error("bad cursor");
    }
    return { modified_date, file_id };
  } catch {
    throw new McpItemError("Invalid cursor.");
  }
}

function searchNeedle(query: string): string {
  return query.replace(/[%_,()]/g, " ").replace(/\s+/g, " ").trim();
}

export type SearchDocsResult = {
  docs: SafeDoc[];
  next_cursor: string | null;
};

export async function searchDocs(
  filters: DocSearchFilters,
  cursor: string | undefined,
  limitInput: unknown,
): Promise<SearchDocsResult> {
  if (filters.usage_status?.trim() === "private") {
    return { docs: [], next_cursor: null };
  }
  const limit = parseLimit(limitInput);
  const after = decodeCursor(cursor);
  const supabase = supabaseAdmin();

  const build = (mode: "text" | "fts") => {
    let q = supabase
      .from("documents")
      .select(LIST_SELECT)
      .eq("deleted", false)
      .neq("usage_status", "private");
    const topic = filters.topic?.trim() ?? "";
    const usage = filters.usage_status?.trim() ?? "";
    if (topic) q = q.eq("topic", topic);
    if (usage) q = q.eq("usage_status", usage);
    const queryText = searchNeedle(filters.query ?? "");
    if (queryText && mode === "text") {
      q = q.or(
        `name.ilike.%${queryText}%,summary.ilike.%${queryText}%,tags.ilike.%${queryText}%,content.ilike.%${queryText}%`,
      );
    }
    if (queryText && mode === "fts") {
      q = q.textSearch("content_tsv", queryText, { type: "websearch", config: "simple" });
    }
    if (after) {
      q = q.or(
        `modified_date.lt.${after.modified_date},and(modified_date.eq.${after.modified_date},file_id.gt.${after.file_id})`,
      );
    }
    return q.order("modified_date", { ascending: false }).order("file_id", { ascending: true }).limit(limit + 1);
  };

  let { data, error } = await build("text");
  if (error && searchNeedle(filters.query ?? "")) {
    const retry = await build("fts");
    data = retry.data;
    error = retry.error;
  }
  if (error) throw new McpItemError("Could not search documents.", 502);

  const rows = ((data ?? []) as DocRow[]).filter(visible);
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  let next_cursor: string | null = null;
  if (hasMore && page.length > 0) {
    const last = page[page.length - 1];
    next_cursor = encodeCursor(text(last.modified_date), last.file_id);
  }
  return { docs: page.map(safeDoc), next_cursor };
}

async function signedMarkdownUrl(storagePath: string): Promise<string | null> {
  const path = storagePath.trim();
  if (!path || path.includes("..") || path.startsWith("/") || !path.startsWith("docs/")) return null;
  const supabase = supabaseAdmin();
  const { data, error } = await supabase.storage.from(DOCS_BUCKET).createSignedUrl(path, SIGNED_URL_TTL_SEC);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}

export async function getDoc(fileIdInput: string): Promise<SafeDocDetail> {
  const fileId = parseFileId(fileIdInput);
  const supabase = supabaseAdmin();
  const { data, error } = await supabase.from("documents").select(DETAIL_SELECT).eq("file_id", fileId).maybeSingle();
  if (error) throw new McpItemError("Could not load document.", 502);
  const row = data as DocRow | null;
  if (!visible(row)) throw new McpItemError("Document not found.", 404);

  const markdown = text(row.content);
  const truncated = markdown.length > DOC_INLINE_CHAR_LIMIT;
  const markdownUrl = truncated ? await signedMarkdownUrl(text(row.storage_path)) : null;
  return {
    ...safeDoc(row),
    markdown: truncated ? markdown.slice(0, DOC_INLINE_CHAR_LIMIT) : markdown,
    markdown_url: markdownUrl,
    truncated,
    inline_char_limit: DOC_INLINE_CHAR_LIMIT,
  };
}

type FacetCache = { at: number; data: Record<string, Record<string, number>> };
let facetCache: FacetCache | null = null;

async function loadFacet(field: "topic" | "usage_status"): Promise<Record<string, number>> {
  const supabase = supabaseAdmin();
  const counts = new Map<string, number>();
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from("documents")
      .select(field)
      .eq("deleted", false)
      .neq("usage_status", "private")
      .order("file_id", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw new McpItemError("Could not load document facets.", 502);
    const page = data ?? [];
    for (const row of page) {
      const value = text((row as Record<string, string | null>)[field]).trim() || "(empty)";
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    if (page.length < pageSize) break;
  }
  return Object.fromEntries([...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])));
}

export async function listDocFacets(): Promise<Record<string, Record<string, number>>> {
  const now = Date.now();
  if (facetCache && now - facetCache.at < FACET_TTL_MS) return facetCache.data;
  const data = {
    topic: await loadFacet("topic"),
    usage_status: await loadFacet("usage_status"),
  };
  facetCache = { at: now, data };
  return data;
}
