export class McpAddItemError extends Error {
  readonly status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "McpAddItemError";
    this.status = status;
  }
}

export type AddItemInput = {
  name?: string;
  url?: string;
  drive_file_id?: string;
  summary?: string;
  tags?: string;
  topic?: string;
  wool?: string;
  has_people?: string;
  quality?: string;
  usage_status?: string;
  storage_bucket?: string;
  storage_path?: string;
  preview_path?: string;
  low_res_path?: string;
  mime_type?: string;
  size_bytes?: number;
  source?: string;
  worker_id?: string;
  model?: string;
};

export type ItemRowInsert = Record<string, string | number | null>;

export interface AddItemDb {
  findByFileIdOrUrl(fileId: string, url: string): Promise<Record<string, unknown> | null>;
  insertItem(row: ItemRowInsert): Promise<Record<string, unknown>>;
  insertRun?(row: Record<string, unknown>): Promise<void>;
}

const FILE_ID = /^[A-Za-z0-9_-]{10,128}$/;
const YES_NO = new Set(["yes", "no"]);
const QUALITY = new Set(["hero", "usable", "reference"]);
const USAGE = new Set(["ok", "check_consent", "private", "to_be_deleted"]);
const SOURCE = new Set(["kiezel", "lennart"]);

function clean(v: string | undefined): string {
  return (v ?? "").trim();
}

export function buildItemRow(input: AddItemInput): ItemRowInsert {
  const name = clean(input.name);
  const url = clean(input.url);
  const driveFileId = clean(input.drive_file_id);
  if (!name) throw new McpAddItemError("name is required.", 400);
  if (!url) throw new McpAddItemError("url is required.", 400);
  if (!/^https:\/\//i.test(url)) throw new McpAddItemError("url must be an https link.", 400);
  if (!FILE_ID.test(driveFileId)) throw new McpAddItemError("drive_file_id is required and must be a valid Drive file id.", 400);

  const wool = clean(input.wool) || "no";
  if (!YES_NO.has(wool)) throw new McpAddItemError("wool must be yes or no.", 400);
  const hasPeople = clean(input.has_people) || "no";
  if (!YES_NO.has(hasPeople)) throw new McpAddItemError("has_people must be yes or no.", 400);
  const quality = clean(input.quality) || "reference";
  if (!QUALITY.has(quality)) throw new McpAddItemError("quality must be hero, usable or reference.", 400);
  const usage = clean(input.usage_status) || (hasPeople === "yes" ? "check_consent" : "ok");
  if (!USAGE.has(usage)) throw new McpAddItemError("usage_status must be ok, check_consent, private or to_be_deleted.", 400);
  const source = clean(input.source);
  if (source && !SOURCE.has(source)) throw new McpAddItemError("source must be kiezel or lennart.", 400);
  if (input.size_bytes != null && (!Number.isFinite(input.size_bytes) || input.size_bytes < 0)) {
    throw new McpAddItemError("size_bytes must be a non-negative number.", 400);
  }

  const row: ItemRowInsert = {
    file_id: driveFileId,
    name,
    url,
    summary: clean(input.summary),
    tags: clean(input.tags),
    topic: clean(input.topic),
    wool,
    has_people: hasPeople,
    quality,
    usage_status: usage,
    mime_type: clean(input.mime_type),
    size_bytes: input.size_bytes != null ? String(Math.floor(input.size_bytes)) : "",
    modified_date: new Date().toISOString(),
    category: "",
    original_folder: "00_Boldwool_All_Flat",
    original_path: "",
    orientation: "",
    semsim_group: null,
  };
  // Optional storage pointers only when explicitly provided; the file stays in Drive.
  if (clean(input.storage_bucket)) row.storage_bucket = clean(input.storage_bucket);
  if (clean(input.storage_path)) row.storage_path = clean(input.storage_path);
  if (clean(input.preview_path)) row.preview_path = clean(input.preview_path);
  if (clean(input.low_res_path)) row.low_res_path = clean(input.low_res_path);
  return row;
}

function publicItem(row: Record<string, unknown>) {
  return {
    id: row.file_id ?? row.id ?? null,
    name: row.name ?? null,
    url: row.url ?? null,
    usage_status: row.usage_status ?? null,
    wool: row.wool ?? null,
  };
}

export async function addItem(input: AddItemInput, db?: AddItemDb) {
  const database = db ?? (await supabaseAddItemDb());
  const row = buildItemRow(input);
  const existing = await database.findByFileIdOrUrl(String(row.file_id), String(row.url));
  if (existing) {
    return { status: "already_indexed" as const, item: publicItem(existing) };
  }
  const inserted = await database.insertItem(row);
  // Runs logging is best-effort: the runs table arrives with PR #26 and must
  // never break indexing when it is absent.
  if (database.insertRun) {
    try {
      await database.insertRun({
        worker_id: clean(input.worker_id) || "W-02",
        model: clean(input.model) || null,
        status: "ok",
        finished_at: new Date().toISOString(),
        input_refs: { tool: "add_item", drive_file_id: row.file_id, source: clean(input.source) || null },
        output_summary: `add_item indexed ${row.name}`,
        output_ref: String(row.file_id),
      });
    } catch {
      // guarded: no runs table yet, or worker row missing
    }
  }
  return { status: "indexed" as const, item: publicItem(inserted) };
}

export async function supabaseAddItemDb(): Promise<AddItemDb> {
  const { supabaseAdmin } = await import("./supabase-admin");
  const supabase = supabaseAdmin() as unknown as {
    from: (table: string) => any;
  };
  const db: AddItemDb = {
    async findByFileIdOrUrl(fileId, url) {
      const byId = await supabase.from("items").select("file_id, name, url, usage_status, wool").eq("file_id", fileId).maybeSingle();
      if (byId.error) throw new McpAddItemError("Could not check for an existing item.", 502);
      if (byId.data) return byId.data;
      const byUrl = await supabase.from("items").select("file_id, name, url, usage_status, wool").eq("url", url).maybeSingle();
      if (byUrl.error) throw new McpAddItemError("Could not check for an existing item.", 502);
      return byUrl.data ?? null;
    },
    async insertItem(row) {
      const { data, error } = await supabase
        .from("items")
        .insert(row)
        .select("file_id, name, url, usage_status, wool")
        .single();
      if (error) {
        // Unique violation racing the duplicate check: report as already indexed.
        if (String(error.code) === "23505") {
          const existing = await this.findByFileIdOrUrl(String(row.file_id), String(row.url));
          if (existing) return existing;
        }
        throw new McpAddItemError("Could not index item.", 502);
      }
      return data;
    },
    async insertRun(row) {
      const { error } = await supabase.from("runs").insert(row);
      if (error) throw error;
    },
  };
  return db;
}
