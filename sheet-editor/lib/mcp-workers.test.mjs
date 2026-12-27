// Step-5 consistency tests. No test framework exists in this repo yet, so
// these use the built-in node:test runner and only read files:
//   node --test lib/mcp-workers.test.mjs
// They verify the migration, the 19-worker seed and the read-only MCP
// surface stay in sync. They do not touch Supabase.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..", "..");

const migration = readFileSync(
  join(repoRoot, "supabase/migrations/20261226200000_prompts_workers_runs_links.sql"),
  "utf8",
);
const seed = readFileSync(join(repoRoot, "supabase/seed/20261226_workers_seed.sql"), "utf8");
const workersModule = readFileSync(join(here, "mcp-workers.ts"), "utf8");

test("migration creates prompts, workers, runs and links idempotently", () => {
  for (const table of ["prompts", "workers", "runs", "links"]) {
    assert.match(migration, new RegExp(`create table if not exists public\\.${table}\\b`));
    assert.match(migration, new RegExp(`alter table public\\.${table} enable row level security`));
  }
});

test("migration constrains status and kind values", () => {
  assert.match(migration, /status in \('draft', 'approved', 'deprecated'\)/);
  assert.match(migration, /status in \('concept', 'active', 'paused', 'stopped'\)/);
  assert.match(migration, /kind in \('built_in', 'configured', 'concept_squad'\)/);
  assert.match(migration, /status in \('running', 'ok', 'error', 'waiting_approval'\)/);
});

test("runs records the model that executed the run (step 6)", () => {
  assert.match(migration, /^\s+model text,/m);
});

test("seed contains exactly 19 workers: 9 built_in, 5 configured, 5 concept_squad", () => {
  const ids = [...seed.matchAll(/^\s+\('([A-Z]-\d{2})',/gm)].map((m) => m[1]);
  assert.equal(ids.length, 19);
  assert.equal(new Set(ids).size, 19);
  for (const kind of ["built_in", "configured", "concept_squad"]) {
    const count = [...seed.matchAll(new RegExp(`', '${kind}',`, "g"))].length;
    assert.equal(count, { built_in: 9, configured: 5, concept_squad: 5 }[kind], kind);
  }
  assert.ok(ids.includes("W-09"), "strategy worker is seeded");
  assert.ok(ids.includes("W-10"), "publication worker is seeded");
});

test("strategy and publication prompts are seeded as draft only, never approved", () => {
  assert.match(seed, /'strategy-pitch-like-a-pro-v1'/);
  assert.match(seed, /'publication-boldwool-v1'/);
  assert.equal([...seed.matchAll(/'draft', '[0-9a-f]{64}'/g)].length, 2);
  assert.doesNotMatch(seed, /'approved'/);
});

test("seed is idempotent", () => {
  assert.match(seed, /on conflict \(id\) do update/);
});

test("MCP workers module is read-only and hides non-approved prompts", () => {
  assert.doesNotMatch(workersModule, /\.(insert|update|upsert|delete)\(/);
  assert.match(workersModule, /\.eq\("status", "approved"\)/);
  for (const fn of ["listWorkers", "getWorker", "searchPrompts", "getPrompt", "listRuns"]) {
    assert.match(workersModule, new RegExp(`export async function ${fn}\\b`));
  }
});
