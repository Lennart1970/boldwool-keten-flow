import { SEMSIM_GROUPS, kindFor, type SheetRow } from "./columns";
import type { ItemRow } from "./database.types";
import { WorkbookError } from "./errors";
import { supabaseAdmin } from "./supabase-admin";

export { WorkbookError };

export const ITEM_HEADERS = [
  "file_id",
  "name",
  "url",
  "category",
  "mime_type",
  "size_bytes",
  "modified_date",
  "original_folder",
  "original_path",
  "summary",
  "topic",
  "has_people",
  "orientation",
  "quality",
  "tags",
  "usage_status",
  "wool",
  "semsim_group",
] as const;

const ITEM_SELECT = [...ITEM_HEADERS, "storage_bucket", "storage_path", "storage_mime_type"].join(", ");
const PAGE_SIZE = 1000;
const FILE_ID = /^[A-Za-z0-9_-]{10,128}$/;
const STORAGE_BUCKET = "boldwool-files";

type ItemRecord = Pick<ItemRow, (typeof ITEM_HEADERS)[number]> &
  Partial<Pick<ItemRow, "storage_bucket" | "storage_path" | "storage_mime_type">>;

function text(value: string | null | undefined): string {
  return value ?? "";
}

function storedPath(record: ItemRecord): string {
  const bucket = text(record.storage_bucket).trim();
  const path = text(record.storage_path).trim();
  if (bucket !== STORAGE_BUCKET || !path || path.includes("..") || path.startsWith("/")) return "";
  return path;
}

function toRow(record: ItemRecord, index: number): SheetRow {
  const values: Record<string, string> = {};
  for (const header of ITEM_HEADERS) values[header] = text(record[header]);
  const stored = storedPath(record) !== "";
  return {
    rowNumber: index + 1,
    values,
    stored,
    fileMime: stored ? text(record.storage_mime_type) || values.mime_type : values.mime_type,
  };
}

function editableValues(values: Record<string, string>): Record<string, string | null> {
  const next: Record<string, string | null> = {};
  for (const header of ITEM_HEADERS) {
    if (header === "file_id") continue;
    const value = values[header] ?? "";
    next[header] = header === "semsim_group" && !value ? null : value;
  }
  return next;
}

export function optionsFromRows(headers: string[], rows: SheetRow[]): Record<string, string[]> {
  const options: Record<string, string[]> = {};
  for (const header of headers) {
    if (kindFor(header) !== "choice") continue;
    const set = new Set<string>();
    for (const row of rows) {
      const value = row.values[header];
      if (value) set.add(value);
    }
    if (header === "category" || header === "topic") set.add("test");
    if (header === "topic") set.add("bodywarmer");
    if (header === "topic") set.add("arnhem");
    if (header === "topic") set.add("woollen hat");
    if (header === "category") set.add("archive");
    if (header === "semsim_group") {
      for (const group of SEMSIM_GROUPS) set.add(group);
    }
    options[header] = [...set].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }
  return options;
}

export function normalizeValues(headers: string[], input: unknown): Record<string, string> {
  if (!input || typeof input !== "object") {
    throw new WorkbookError("Row values are required.");
  }
  const source = input as Record<string, unknown>;
  const values: Record<string, string> = {};
  for (const header of headers) {
    const raw = source[header];
    values[header] = raw == null ? "" : String(raw).trim();
  }
  if (headers.includes("name") && !values.name) {
    throw new WorkbookError("name is required.");
  }
  if (headers.includes("file_id") && !values.file_id) {
    throw new WorkbookError("file_id is required.");
  }
  if (values.size_bytes && values.size_bytes.length > 40) {
    throw new WorkbookError("size_bytes is too long.");
  }
  if (values.modified_date && !/^\d{4}-\d{2}-\d{2}$/.test(values.modified_date)) {
    throw new WorkbookError("modified_date must be YYYY-MM-DD.");
  }
  if (values.url && !/^https?:\/\//i.test(values.url)) {
    throw new WorkbookError("url must start with http:// or https://.");
  }
  for (const header of headers) {
    if (values[header].startsWith("=") || values[header].startsWith("+")) {
      throw new WorkbookError(`${header} cannot start with a formula character.`);
    }
  }
  return values;
}

export async function loadItemsByFileIds(fileIds: string[]): Promise<SheetRow[]> {
  const ids = [...new Set(fileIds.map((id) => id.trim()).filter(Boolean))];
  if (ids.length === 0) return [];
  const supabase = supabaseAdmin();
  const { data, error } = await supabase.from("items").select(ITEM_SELECT).in("file_id", ids);
  if (error) throw new WorkbookError("Could not load rows from Supabase.", 502);
  const records = (data ?? []) as unknown as ItemRecord[];
  const byId = new Map(records.map((record) => [text(record.file_id), record]));
  return fileIds.map((fileId, index) => {
    const record = byId.get(fileId.trim());
    if (!record) throw new WorkbookError(`Collection item is missing from the index (${fileId}).`, 404);
    return toRow(record, index);
  });
}

export async function loadItems(): Promise<SheetRow[]> {
  const supabase = supabaseAdmin();
  const records: ItemRecord[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("items")
      .select(ITEM_SELECT)
      .order("name", { ascending: true })
      .order("file_id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new WorkbookError("Could not load rows from Supabase.", 502);
    const page = (data ?? []) as unknown as ItemRecord[];
    records.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  return records.map((record, index) => toRow(record, index));
}

export async function itemAt(rowNumber: number): Promise<SheetRow> {
  if (!Number.isInteger(rowNumber) || rowNumber < 1) {
    throw new WorkbookError("That row is missing.");
  }
  const supabase = supabaseAdmin();
  const index = rowNumber - 1;
  const { data, error } = await supabase
    .from("items")
    .select(ITEM_SELECT)
    .order("name", { ascending: true })
    .order("file_id", { ascending: true })
    .range(index, index);
  if (error) throw new WorkbookError("Could not load rows from Supabase.", 502);
  const record = ((data ?? []) as unknown as ItemRecord[])[0];
  if (!record) throw new WorkbookError("That row is no longer in the index. Reload and try again.", 409);
  return toRow(record, index);
}

export async function updateItem(fileId: string, values: Record<string, string>): Promise<SheetRow> {
  if (!fileId) throw new WorkbookError("file_id is required.");
  if (values.file_id && values.file_id !== fileId) {
    throw new WorkbookError("file_id cannot be changed.");
  }
  const supabase = supabaseAdmin();
  const { data, error } = await supabase
    .from("items")
    .update({
      ...editableValues(values),
      dirty: true,
      local_updated_at: new Date().toISOString(),
    })
    .eq("file_id", fileId)
    .select(ITEM_SELECT)
    .maybeSingle();
  if (error) throw new WorkbookError("Could not save that row to Supabase.", 502);
  if (!data) throw new WorkbookError("That row is no longer in the index. Reload and try again.", 409);
  const rows = await loadItems();
  const saved = rows.find((row) => row.values.file_id === fileId);
  if (!saved) throw new WorkbookError("That row is no longer in the index. Reload and try again.", 409);
  return saved;
}

export async function appendItem(values: Record<string, string>): Promise<SheetRow> {
  const supabase = supabaseAdmin();
  const { error } = await supabase.from("items").insert({
    file_id: values.file_id,
    ...editableValues(values),
    dirty: true,
    local_updated_at: new Date().toISOString(),
  });
  if (error) {
    if (error.code === "23505") throw new WorkbookError("That file_id is already in the index.", 409);
    throw new WorkbookError("Could not add that row to Supabase.", 502);
  }
  const rows = await loadItems();
  const saved = rows.find((row) => row.values.file_id === values.file_id);
  if (!saved) throw new WorkbookError("The new row was saved but could not be reloaded.", 502);
  return saved;
}

function decodeBytes(value: unknown): Buffer | null {
  if (!value) return null;
  if (typeof value === "string") {
    if (value.startsWith("\\x")) return Buffer.from(value.slice(2), "hex");
    return Buffer.from(value, "base64");
  }
  if (value instanceof Uint8Array) return Buffer.from(value);
  if (Array.isArray(value)) return Buffer.from(value);
  return null;
}

export async function readStoredPreview(fileId: string): Promise<{ bytes: Buffer; mimeType: string } | null> {
  const supabase = supabaseAdmin();
  const { data, error } = await supabase
    .from("previews")
    .select("mime_type, bytes")
    .eq("file_id", fileId)
    .maybeSingle();
  if (error) throw new WorkbookError("Could not load the stored preview.", 502);
  if (!data) return null;
  const bytes = decodeBytes(data.bytes);
  if (!bytes || bytes.length === 0) return null;
  const mimeType = typeof data.mime_type === "string" && data.mime_type.startsWith("image/") ? data.mime_type : "image/jpeg";
  return { bytes, mimeType };
}

export type StoredFile = {
  bytes: Buffer;
  mimeType: string;
  name: string;
};

function safeMime(value: string | null | undefined): string {
  const mime = (value ?? "").trim().toLowerCase();
  if (/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/.test(mime)) return mime;
  return "application/octet-stream";
}

export async function readStoredFile(fileId: string): Promise<StoredFile | null> {
  if (!FILE_ID.test(fileId)) throw new WorkbookError("That file id is not valid.");
  const supabase = supabaseAdmin();
  const { data, error } = await supabase
    .from("items")
    .select("file_id, name, mime_type, storage_bucket, storage_path, storage_mime_type")
    .eq("file_id", fileId)
    .maybeSingle();
  if (error) throw new WorkbookError("Could not load that file from Supabase.", 502);
  if (!data) return null;
  const record = data as ItemRecord;
  const path = storedPath(record);
  if (!path) return null;
  const downloaded = await supabase.storage.from(STORAGE_BUCKET).download(path);
  if (downloaded.error || !downloaded.data) {
    throw new WorkbookError("Could not read the stored file.", 502);
  }
  const bytes = Buffer.from(await downloaded.data.arrayBuffer());
  if (bytes.length === 0) return null;
  const mimeType = safeMime(record.storage_mime_type) !== "application/octet-stream"
    ? safeMime(record.storage_mime_type)
    : safeMime(record.mime_type);
  return { bytes, mimeType, name: text(record.name) };
}

export function fileResponseMime(mimeType: string): string {
  if (mimeType === "text/html" || mimeType === "image/svg+xml" || mimeType === "application/xhtml+xml") {
    return "text/plain; charset=utf-8";
  }
  if (mimeType.startsWith("text/") || mimeType === "application/json" || mimeType === "application/javascript") {
    return `${mimeType}; charset=utf-8`;
  }
  return mimeType;
}
