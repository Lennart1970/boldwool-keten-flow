import { kindFor, type SheetRow } from "./columns";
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
] as const;

const ITEM_SELECT = ITEM_HEADERS.join(", ");
const PAGE_SIZE = 1000;

type ItemRecord = Record<(typeof ITEM_HEADERS)[number], string | null>;

function text(value: string | null | undefined): string {
  return value ?? "";
}

function toRow(record: ItemRecord, index: number): SheetRow {
  const values: Record<string, string> = {};
  for (const header of ITEM_HEADERS) values[header] = text(record[header]);
  return { rowNumber: index + 1, values };
}

function editableValues(values: Record<string, string>): Record<string, string> {
  const next: Record<string, string> = {};
  for (const header of ITEM_HEADERS) {
    if (header === "file_id") continue;
    next[header] = values[header] ?? "";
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
    options[header] = [...set].sort((a, b) => a.localeCompare(b));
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
