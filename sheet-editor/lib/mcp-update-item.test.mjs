// update_item tests with an in-memory fake db. Never touches Supabase.
// Run: node --test lib/mcp-update-item.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(join(here, "mcp-update-item.ts"), "utf8");
const server = readFileSync(join(here, "mcp-server.ts"), "utf8");

import { buildItemPatch, updateItem } from "./mcp-update-item.ts";

function fakeDb() {
  const rows = [
    {
      file_id: "ABC123456789",
      name: "collage-wassen.jpg",
      url: "https://drive.google.com/file/d/ABC123456789/view",
      summary: "oude summary",
      tags: "oud",
      topic: "wassen",
      wool: "yes",
      has_people: "yes",
      quality: "reference",
      usage_status: "check_consent",
      mime_type: "image/jpeg",
      size_bytes: "12345",
      modified_date: "2026-12-30T10:00:00.000Z",
    },
  ];
  const runs = [];
  return {
    rows, runs,
    async findByFileId(fileId) { return rows.find(r => r.file_id === fileId) ?? null; },
    async updateItem(fileId, patch) {
      const row = rows.find(r => r.file_id === fileId);
      if (!row) return null;
      Object.assign(row, patch);
      return row;
    },
    async insertRun(row) { runs.push(row); },
  };
}

test("update of every editable field type succeeds and is logged", async () => {
  const db = fakeDb();
  const res = await updateItem({
    file_id: "ABC123456789",
    summary: "nieuwe summary",
    tags: "wol, wassen, ultrasoon",
    topic: "30dec metingen en opstelling",
    wool: "yes",
    has_people: "no",
    quality: "usable",
    usage_status: "ok",
    source: "lennart",
  }, db);
  assert.equal(res.status, "updated");
  assert.equal(res.item.summary, "nieuwe summary");
  assert.equal(res.item.tags, "wol, wassen, ultrasoon");
  assert.equal(res.item.topic, "30dec metingen en opstelling");
  assert.equal(res.item.has_people, "no");
  assert.equal(res.item.quality, "usable");
  assert.equal(res.item.usage_status, "ok");
  assert.equal(db.runs.length, 1);
  assert.equal(db.runs[0].worker_id, "W-02");
  assert.equal(db.runs[0].input_refs.tool, "update_item");
  assert.deepEqual(
    [...db.runs[0].input_refs.fields].sort(),
    ["has_people", "quality", "summary", "tags", "topic", "usage_status", "wool"],
  );
});

test("identity and system fields stay untouched", async () => {
  const db = fakeDb();
  const before = { ...db.rows[0] };
  await updateItem({ file_id: "ABC123456789", summary: "alleen summary" }, db);
  for (const field of ["file_id", "name", "url", "mime_type", "size_bytes", "modified_date"]) {
    assert.equal(db.rows[0][field], before[field], field);
  }
});

test("forbidden and unknown fields are rejected, nothing changes", async () => {
  const db = fakeDb();
  for (const extra of [
    { name: "nieuw.jpg" },
    { url: "https://example.com/x" },
    { drive_file_id: "XYZ123456789" },
    { modified_date: "2027-01-01T00:00:00.000Z" },
    { mime_type: "image/png" },
    { size_bytes: 999 },
    { storage_path: "evil/path" },
    { category: "image" },
    { onbekend_veld: "x" },
  ]) {
    await assert.rejects(
      () => updateItem({ file_id: "ABC123456789", summary: "s", ...extra }, db),
      /is not editable/,
    );
  }
  assert.equal(db.rows[0].summary, "oude summary");
  assert.equal(db.runs.length, 0);
});

test("invalid enum values are rejected", async () => {
  const db = fakeDb();
  for (const bad of [
    { wool: "maybe" },
    { has_people: "ja" },
    { quality: "premium" },
    { usage_status: "public" },
    { source: "iemand" },
  ]) {
    await assert.rejects(() => updateItem({ file_id: "ABC123456789", summary: "s", ...bad }, db));
  }
  assert.equal(db.rows[0].summary, "oude summary");
});

test("empty update is rejected", async () => {
  const db = fakeDb();
  await assert.rejects(() => updateItem({ file_id: "ABC123456789" }, db), /At least one editable field/);
  assert.throws(() => buildItemPatch({ file_id: "ABC123456789", source: "kiezel" }), /At least one/);
});

test("unknown item gives not-found and inserts nothing", async () => {
  const db = fakeDb();
  await assert.rejects(
    () => updateItem({ file_id: "ZZZ123456789", summary: "s" }, db),
    /Item not found.*Nothing was inserted/,
  );
  assert.equal(db.rows.length, 1);
  assert.equal(db.runs.length, 0);
});

test("overlong summary, tags and topic are rejected", async () => {
  const db = fakeDb();
  await assert.rejects(() => updateItem({ file_id: "ABC123456789", summary: "x".repeat(2001) }, db), /at most 2000/);
  await assert.rejects(() => updateItem({ file_id: "ABC123456789", tags: "x".repeat(1001) }, db), /at most 1000/);
  await assert.rejects(() => updateItem({ file_id: "ABC123456789", topic: "x".repeat(201) }, db), /at most 200/);
});

test("runs logging failure does not break the update", async () => {
  const db = fakeDb();
  db.insertRun = async () => { throw new Error("runs table missing"); };
  const res = await updateItem({ file_id: "ABC123456789", quality: "hero" }, db);
  assert.equal(res.status, "updated");
  assert.equal(db.rows[0].quality, "hero");
});

test("tool surface: update_item registered strict, no delete or bulk", () => {
  assert.match(server, /"update_item"/);
  assert.match(server, /\.strict\(\)/);
  assert.doesNotMatch(server, /delete_item/);
  assert.doesNotMatch(source, /\.delete\(|\.upsert\(/);
  // The only insert is the runs log; items are updated, never inserted.
  assert.doesNotMatch(source, /from\("items"\)[^;]*\.insert\(/s);
});

test("usage_status to_be_deleted marks an item without deleting it", async () => {
  const db = fakeDb();
  const res = await updateItem(
    { file_id: "ABC123456789", usage_status: "to_be_deleted", source: "lennart" },
    db,
  );
  assert.equal(res.status, "updated");
  assert.equal(res.item.usage_status, "to_be_deleted");
  assert.equal(db.rows.length, 1);
  assert.equal(db.rows[0].usage_status, "to_be_deleted");
  // Both add_item and update_item accept the value in the server schema,
  // and search_items filters usage_status by exact match, so marked
  // items stay visible and filterable.
  const enums = server.match(/z\.enum\(\["ok", "check_consent", "private", "to_be_deleted"\]\)/g) ?? [];
  assert.equal(enums.length, 2);
});
