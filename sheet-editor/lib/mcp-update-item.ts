// update_item: narrow metadata update for one existing index item.
// Only summary, tags, topic, wool, has_people, quality and usage_status can
// change. Identity and system fields (name, url, drive_file_id/file_id,
// modified_date, mime_type, size_bytes, storage pointers, ...) are never
// touched; unknown or forbidden fields are rejected, not silently ignored.
// No delete and no bulk update exist. Every update is logged in runs,
// best-effort, exactly like add_item.

export class McpUpdateItemError extends Error {
  readonly status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "McpUpdateItemError";
    this.status = status;
  }
}

export type UpdateItemInput = {
  file_id?: string;
  summary?: string;
  tags?: string;
  topic?: string;
  wool?: string;
  has_people?: string;
  quality?: string;
  usage_status?: string;
  source?: string;
  worker_id?: string;
  model?: string;
  // Index signature so forbidden/unknown fields reach validation and are
  // rejected with a clear error instead of being stripped upstream.
  [key: string]: unknown;
};

export type ItemPatch = Record<string, string>;

export interface UpdateItemDb {
  findByFileId(fileId: string): Promise<Record<string, unknown> | null>;
  updateItem(fileId: string, patch: ItemPatch): Promise<Record<string, unknown> | null>;
  insertRun?(row: Record<string, unknown>): Promise<void>;
}

const FILE_ID = /^[A-Za-z0-9_-]{10,128}$/;
const YES_NO = new Set(["yes", "no"]);
const QUALITY = new Set(["hero", "usable", "reference"]);
const USAGE = new Set(["ok", "check_consent", "private", "to_be_deleted"]);
const SOURCE = new Set(["kiezel", "lennart"]);

export const EDITABLE_FIELDS = [
  "summary",
  "tags",
  "topic",
  "wool",
  "has_people",
  "quality",
  "usage_status",
] as const;

const ALLOWED_KEYS = new Set<string>([
  "file_id",
  ...EDITABLE_FIELDS,
  "source",
  "worker_id",
  "model",
]);

const MAX_LENGTH: Record<string, number> = {
  summary: 2000,
  tags: 1000,
  topic: 200,
};

function clean(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

export function buildItemPatch(input: UpdateItemInput): { fileId: string; patch: ItemPatch } {
  for (const key of Object.keys(input)) {
    if (!ALLOWED_KEYS.has(key)) {
      throw new McpUpdateItemError(
        `Field "${key}" is not editable. Editable fields: ${EDITABLE_FIELDS.join(", ")}.`,
        400,
      );
    }
  }

  const fileId = clean(input.file_id);
  if (!FILE_ID.test(fileId)) {
    throw new McpUpdateItemError("file_id is required and must be a valid file id.", 400);
  }

  const source = clean(input.source);
  if (source && !SOURCE.has(source)) {
    throw new McpUpdateItemError("source must be kiezel or lennart.", 400);
  }

  const patch: ItemPatch = {};
  for (const field of ["summary", "tags", "topic"] as const) {
    if (input[field] !== undefined) {
      if (typeof input[field] !== "string") {
        throw new McpUpdateItemError(`${field} must be a string.`, 400);
      }
      const value = clean(input[field]);
      if (value.length > MAX_LENGTH[field]) {
        throw new McpUpdateItemError(`${field} must be at most ${MAX_LENGTH[field]} characters.`, 400);
      }
      patch[field] = value;
    }
  }
  const enums: Array<[string, Set<string>, string]> = [
    ["wool", YES_NO, "wool must be yes or no."],
    ["has_people", YES_NO, "has_people must be yes or no."],
    ["quality", QUALITY, "quality must be hero, usable or reference."],
    ["usage_status", USAGE, "usage_status must be ok, check_consent, private or to_be_deleted."],
  ];
  for (const [field, allowed, message] of enums) {
    if (input[field] !== undefined) {
      const value = clean(input[field]);
      if (!allowed.has(value)) throw new McpUpdateItemError(message, 400);
      patch[field] = value;
    }
  }

  if (Object.keys(patch).length === 0) {
    throw new McpUpdateItemError(
      `At least one editable field is required: ${EDITABLE_FIELDS.join(", ")}.`,
      400,
    );
  }
  return { fileId, patch };
}

function publicItem(row: Record<string, unknown>) {
  return {
    file_id: row.file_id ?? null,
    name: row.name ?? null,
    url: row.url ?? null,
    summary: row.summary ?? null,
    tags: row.tags ?? null,
    topic: row.topic ?? null,
    wool: row.wool ?? null,
    has_people: row.has_people ?? null,
    quality: row.quality ?? null,
    usage_status: row.usage_status ?? null,
    modified_date: row.modified_date ?? null,
  };
}

export async function updateItem(input: UpdateItemInput, db?: UpdateItemDb) {
  const database = db ?? (await supabaseUpdateItemDb());
  const { fileId, patch } = buildItemPatch(input);
  const existing = await database.findByFileId(fileId);
  if (!existing) {
    throw new McpUpdateItemError(`Item not found for file_id ${fileId}. Nothing was inserted.`, 404);
  }
  const updated = await database.updateItem(fileId, patch);
  if (!updated) {
    throw new McpUpdateItemError(`Item not found for file_id ${fileId}. Nothing was inserted.`, 404);
  }
  // Runs logging is best-effort, like add_item: it must never break the update.
  if (database.insertRun) {
    try {
      await database.insertRun({
        worker_id: clean(input.worker_id) || "W-02",
        model: clean(input.model) || null,
        status: "ok",
        finished_at: new Date().toISOString(),
        input_refs: {
          tool: "update_item",
          file_id: fileId,
          fields: Object.keys(patch),
          source: clean(input.source) || null,
        },
        output_summary: `update_item updated ${Object.keys(patch).join(", ")} for ${String(updated.name ?? fileId)}`,
        output_ref: fileId,
      });
    } catch {
      // guarded: runs table or worker row missing
    }
  }
  return { status: "updated" as const, item: publicItem(updated) };
}

const SAFE_COLUMNS =
  "file_id, name, url, summary, tags, topic, wool, has_people, quality, usage_status, modified_date";

export async function supabaseUpdateItemDb(): Promise<UpdateItemDb> {
  const { supabaseAdmin } = await import("./supabase-admin");
  const supabase = supabaseAdmin() as unknown as {
    from: (table: string) => any;
  };
  const db: UpdateItemDb = {
    async findByFileId(fileId) {
      const { data, error } = await supabase
        .from("items")
        .select(SAFE_COLUMNS)
        .eq("file_id", fileId)
        .maybeSingle();
      if (error) throw new McpUpdateItemError("Could not look up the item.", 502);
      return data ?? null;
    },
    async updateItem(fileId, patch) {
      const { data, error } = await supabase
        .from("items")
        .update(patch)
        .eq("file_id", fileId)
        .select(SAFE_COLUMNS)
        .maybeSingle();
      if (error) throw new McpUpdateItemError("Could not update item.", 502);
      return data ?? null;
    },
    async insertRun(row) {
      const { error } = await supabase.from("runs").insert(row);
      if (error) throw error;
    },
  };
  return db;
}
