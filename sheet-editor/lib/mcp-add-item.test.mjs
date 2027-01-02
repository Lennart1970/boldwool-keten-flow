// add_item tests with an in-memory fake db. Never touches Supabase.
// Run: node --test lib/mcp-add-item.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(join(here, "mcp-add-item.ts"), "utf8");
const server = readFileSync(join(here, "mcp-server.ts"), "utf8");

import { buildItemRow, addItem } from "./mcp-add-item.ts";

function fakeDb() {
  const rows = [];
  const runs = [];
  return {
    rows, runs,
    async findByFileIdOrUrl(fileId, url) { return rows.find(r => r.file_id === fileId || r.url === url) ?? null; },
    async insertItem(row) { rows.push(row); return row; },
    async insertRun(row) { runs.push(row); },
  };
}
const base = { name: "collage-wassen.jpg", url: "https://drive.google.com/file/d/ABC123456789/view", drive_file_id: "ABC123456789" };

test("insert of a new item succeeds and is findable", async () => {
  const db = fakeDb();
  const res = await addItem({ ...base, wool: "yes" }, db);
  assert.equal(res.status, "indexed");
  assert.equal(db.rows.length, 1);
  assert.equal(db.rows[0].file_id, "ABC123456789");
  assert.equal(db.runs.length, 1);
  assert.equal(db.runs[0].worker_id, "W-02");
});

test("second insert with same drive_file_id gives already_indexed, no duplicate", async () => {
  const db = fakeDb();
  await addItem(base, db);
  const res = await addItem(base, db);
  assert.equal(res.status, "already_indexed");
  assert.equal(db.rows.length, 1);
});

test("has_people yes without usage_status defaults to check_consent", () => {
  assert.equal(buildItemRow({ ...base, has_people: "yes" }).usage_status, "check_consent");
  assert.equal(buildItemRow(base).usage_status, "ok");
  assert.equal(buildItemRow({ ...base, has_people: "yes", usage_status: "private" }).usage_status, "private");
  assert.equal(buildItemRow({ ...base, usage_status: "to_be_deleted" }).usage_status, "to_be_deleted");
});

test("wool defaults to no", () => {
  assert.equal(buildItemRow(base).wool, "no");
});

test("add_item stays insert-only; update_item exists, delete does not", () => {
  assert.doesNotMatch(source, /\.update\(|\.delete\(|\.upsert\(/);
  assert.match(server, /"add_item"/);
  assert.match(server, /"update_item"/);
  assert.doesNotMatch(server, /delete_item/);
});

test("invalid input without url fails without insert", async () => {
  const db = fakeDb();
  await assert.rejects(() => addItem({ name: "x", drive_file_id: "ABC123456789" }, db), /url is required/);
  assert.equal(db.rows.length, 0);
});

test("runs logging failure does not break indexing", async () => {
  const db = fakeDb();
  db.insertRun = async () => { throw new Error("runs table missing"); };
  const res = await addItem(base, db);
  assert.equal(res.status, "indexed");
});
