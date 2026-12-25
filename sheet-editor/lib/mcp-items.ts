import { ITEM_HEADERS } from "./items";
import { isSafeLowResPath } from "./low-res";
import { supabaseAdmin } from "./supabase-admin";

export const STORAGE_BUCKET = "boldwool-files";
const FILE_ID = /^[A-Za-z0-9_-]{10,128}$/;
const SIGNED_URL_TTL_SEC = 3600;
const DEFAULT_LIMIT = 60;
const MAX_LIMIT = 60;

const FACET_FIELDS = [
  "category",
  "topic",
  "quality",
  "usage_status",
  "wool",
  "has_people",
  "orientation",
  "semsim_group",
] as const;

export type McpSearchFilters = {
  query?: string;
  category?: string;
  topic?: string;
  quality?: string;
  usage_status?: string;
  wool?: string;
  has_people?: string;
  orientation?: string;
  semsim_group?: string;
  mime_type?: string;
};

export type SafeItem = {
  file_id: string;
  name: string;
  url: string;
  category: string;
  mime_type: string;
  size_bytes: string;
  modified_date: string;
  original_folder: string;
  original_path: string;
  summary: string;
  topic: string;
  has_people: string;
  orientation: string;
  quality: string;
  tags: string;
  usage_status: string;
  wool: string;
  semsim_group: string;
  has_storage: boolean;
  thumbnail_url: string | null;
};

export type SafeItemDetail = SafeItem & {
  preview_url: string | null;
  file_url: string | null;
  drive_url: string | null;
};

export type SimilarItem = SafeItem & {
  similarity: number;
};

type RawRow = Record<string, string | null | undefined> & {
  storage_bucket?: string | null;
  storage_path?: string | null;
  low_res_path?: string | null;
  preview_path?: string | null;
};

function text(value: string | null | undefined): string {
  return value ?? "";
}

export function parseFileId(fileId: string): string {
  const id = fileId.trim();
  if (!FILE_ID.test(id)) throw new McpItemError("Invalid file_id.", 400);
  return id;
}

export class McpItemError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
    this.name = "McpItemError";
  }
}

function storedPath(record: RawRow): string {
  const bucket = text(record.storage_bucket).trim();
  const path = text(record.storage_path).trim();
  if (bucket !== STORAGE_BUCKET || !path || path.includes("..") || path.startsWith("/")) return "";
  return path;
}

function safeBucketPath(path: string | null | undefined): string {
  const cleaned = text(path).trim();
  if (!cleaned || cleaned.includes("..") || cleaned.startsWith("/") || cleaned.includes("\\")) return "";
  return cleaned;
}

function isImageRecord(record: RawRow): boolean {
  const mime = text(record.mime_type).toLowerCase();
  const name = text(record.name);
  const category = text(record.category);
  return mime.startsWith("image/") || category === "image" || /\.(png|jpe?g|gif|webp|heif|heic|bmp|svg)$/i.test(name);
}

function thumbnailStoragePath(record: RawRow): string {
  const original = storedPath(record);
  const lowRes = text(record.low_res_path).trim();
  const fileId = text(record.file_id);
  if (lowRes && isSafeLowResPath(fileId, lowRes, original)) return lowRes;
  const preview = safeBucketPath(record.preview_path);
  if (preview) return preview;
  if (original && isImageRecord(record)) return original;
  return "";
}

function previewStoragePath(record: RawRow): string {
  const thumb = thumbnailStoragePath(record);
  if (thumb) return thumb;
  return "";
}

function fileStoragePath(record: RawRow): string {
  return storedPath(record);
}

function driveUrl(record: RawRow): string | null {
  const url = text(record.url).trim();
  if (!url || !/^https?:\/\//i.test(url)) return null;
  return url;
}

function pickSafeFields(record: RawRow): Omit<SafeItem, "has_storage" | "thumbnail_url"> {
  const out: Record<string, string> = {};
  for (const key of ITEM_HEADERS) {
    out[key] = text(record[key]);
  }
  return out as Omit<SafeItem, "has_storage" | "thumbnail_url">;
}

type PathNeed = { file_id: string; thumb?: string; preview?: string; file?: string };

async function signPaths(needs: PathNeed[]): Promise<Map<string, string>> {
  const unique = [...new Set(needs.flatMap((n) => [n.thumb, n.preview, n.file].filter(Boolean) as string[]))];
  const map = new Map<string, string>();
  if (unique.length === 0) return map;
  const supabase = supabaseAdmin();
  const { data, error } = await supabase.storage.from(STORAGE_BUCKET).createSignedUrls(unique, SIGNED_URL_TTL_SEC);
  if (error || !data) return map;
  for (const entry of data) {
    if (entry.path && entry.signedUrl && !entry.error) map.set(entry.path, entry.signedUrl);
  }
  return map;
}

function attachUrls(
  record: RawRow,
  signed: Map<string, string>,
  options?: { withDetail?: boolean },
): SafeItem | SafeItemDetail {
  const base = pickSafeFields(record);
  const storage = storedPath(record) !== "";
  const thumbPath = thumbnailStoragePath(record);
  const item: SafeItem = {
    ...base,
    semsim_group: base.semsim_group ?? "",
    has_storage: storage,
    thumbnail_url: thumbPath ? signed.get(thumbPath) ?? null : null,
  };
  if (!options?.withDetail) return item;
  const previewPath = previewStoragePath(record);
  const filePath = fileStoragePath(record);
  return {
    ...item,
    preview_url: previewPath ? signed.get(previewPath) ?? null : null,
    file_url: filePath ? signed.get(filePath) ?? null : null,
    drive_url: driveUrl(record),
  };
}

export type SearchItemsResult = {
  items: SafeItem[];
  next_cursor: string | null;
};

function parseLimit(limit: unknown): number {
  if (limit == null || limit === "") return DEFAULT_LIMIT;
  const n = typeof limit === "number" ? limit : Number(limit);
  if (!Number.isFinite(n) || n < 1) throw new McpItemError("limit must be a positive number.");
  return Math.min(Math.floor(n), MAX_LIMIT);
}

export function encodeCursor(modifiedDate: string, fileId: string): string {
  return Buffer.from(JSON.stringify({ modified_date: modifiedDate, file_id: fileId }), "utf8").toString("base64url");
}

export function decodeCursor(cursor: string | undefined): { modified_date: string; file_id: string } | null {
  if (!cursor?.trim()) return null;
  try {
    const parsed = JSON.parse(Buffer.from(cursor.trim(), "base64url").toString("utf8")) as {
      modified_date?: unknown;
      file_id?: unknown;
    };
    const modified_date = String(parsed.modified_date ?? "");
    const file_id = String(parsed.file_id ?? "");
    if (!modified_date || !FILE_ID.test(file_id)) throw new Error("bad cursor");
    return { modified_date, file_id };
  } catch {
    throw new McpItemError("Invalid cursor.");
  }
}

function applyEqualityFilters(
  query: ReturnType<ReturnType<typeof supabaseAdmin>["from"]>,
  filters: McpSearchFilters,
) {
  let q = query;
  const pairs: [keyof McpSearchFilters, string][] = [
    ["category", filters.category ?? ""],
    ["topic", filters.topic ?? ""],
    ["quality", filters.quality ?? ""],
    ["usage_status", filters.usage_status ?? ""],
    ["wool", filters.wool ?? ""],
    ["has_people", filters.has_people ?? ""],
    ["orientation", filters.orientation ?? ""],
    ["semsim_group", filters.semsim_group ?? ""],
    ["mime_type", filters.mime_type ?? ""],
  ];
  for (const [field, value] of pairs) {
    const v = value.trim();
    if (v) q = q.eq(field, v);
  }
  return q;
}

const RAW_SELECT = [
  ...ITEM_HEADERS,
  "storage_bucket",
  "storage_path",
  "low_res_path",
  "preview_path",
].join(", ");

export async function searchItems(
  filters: McpSearchFilters,
  cursor: string | undefined,
  limitInput: unknown,
): Promise<SearchItemsResult> {
  const limit = parseLimit(limitInput);
  const after = decodeCursor(cursor);
  const supabase = supabaseAdmin();

  const build = () => {
    let q = supabase.from("items").select(RAW_SELECT);
    q = applyEqualityFilters(q, filters);
    const queryText = filters.query?.trim() ?? "";
    if (queryText) {
      const escaped = queryText.replace(/[%_]/g, "\\$&");
      q = q.or(
        `name.ilike.%${escaped}%,summary.ilike.%${escaped}%,tags.ilike.%${escaped}%,topic.ilike.%${escaped}%`,
      );
    }
    if (after) {
      q = q.or(
        `modified_date.lt.${after.modified_date},and(modified_date.eq.${after.modified_date},file_id.gt.${after.file_id})`,
      );
    }
    return q.order("modified_date", { ascending: false }).order("file_id", { ascending: true }).limit(limit + 1);
  };

  let { data, error } = await build();
  if (error && filters.query?.trim()) {
    let q = supabase.from("items").select(RAW_SELECT);
    q = applyEqualityFilters(q, filters);
    const queryText = filters.query.trim();
    q = q.textSearch("search_vector", queryText, { type: "websearch" });
    if (after) {
      q = q.or(
        `modified_date.lt.${after.modified_date},and(modified_date.eq.${after.modified_date},file_id.gt.${after.file_id})`,
      );
    }
    const retry = await q
      .order("modified_date", { ascending: false })
      .order("file_id", { ascending: true })
      .limit(limit + 1);
    data = retry.data;
    error = retry.error;
  }

  if (error) throw new McpItemError("Could not search items.", 502);
  const rows = (data ?? []) as unknown as RawRow[];
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;

  const pathNeeds: PathNeed[] = page.map((r) => ({
    file_id: text(r.file_id),
    thumb: thumbnailStoragePath(r) || undefined,
  }));
  const signed = await signPaths(pathNeeds);
  const items = page.map((r) => attachUrls(r, signed) as SafeItem);

  let next_cursor: string | null = null;
  if (hasMore && page.length > 0) {
    const last = page[page.length - 1];
    next_cursor = encodeCursor(text(last.modified_date), text(last.file_id));
  }
  return { items, next_cursor };
}

export async function getItem(fileIdInput: string): Promise<SafeItemDetail> {
  const fileId = parseFileId(fileIdInput);
  const supabase = supabaseAdmin();
  const { data, error } = await supabase.from("items").select(RAW_SELECT).eq("file_id", fileId).maybeSingle();
  if (error) throw new McpItemError("Could not load item.", 502);
  if (!data) throw new McpItemError("Item not found.", 404);
  const record = data as unknown as RawRow;
  const signed = await signPaths([
    {
      file_id: fileId,
      thumb: thumbnailStoragePath(record) || undefined,
      preview: previewStoragePath(record) || undefined,
      file: fileStoragePath(record) || undefined,
    },
  ]);
  return attachUrls(record, signed, { withDetail: true }) as SafeItemDetail;
}

type FacetCache = { at: number; data: Record<string, Record<string, number>> };
let facetCache: FacetCache | null = null;
const FACET_TTL_MS = 10 * 60 * 1000;

async function loadFacetField(field: (typeof FACET_FIELDS)[number]): Promise<Record<string, number>> {
  const supabase = supabaseAdmin();
  const counts = new Map<string, number>();
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from("items")
      .select(field)
      .order("file_id", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw new McpItemError("Could not load facets.", 502);
    const page = data ?? [];
    for (const row of page) {
      const value = text((row as Record<string, string | null>)[field]).trim() || "(empty)";
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    if (page.length < pageSize) break;
  }
  const sorted = Object.fromEntries([...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])));
  return sorted;
}

export async function listFacets(): Promise<Record<string, Record<string, number>>> {
  const now = Date.now();
  if (facetCache && now - facetCache.at < FACET_TTL_MS) return facetCache.data;
  const data: Record<string, Record<string, number>> = {};
  for (const field of FACET_FIELDS) {
    data[field] = await loadFacetField(field);
  }
  facetCache = { at: now, data };
  return data;
}

export async function findSimilar(
  fileIdInput: string,
  matchCountInput: unknown,
): Promise<SimilarItem[]> {
  const fileId = parseFileId(fileIdInput);
  let matchCount = 12;
  if (matchCountInput != null && matchCountInput !== "") {
    const n = typeof matchCountInput === "number" ? matchCountInput : Number(matchCountInput);
    if (!Number.isFinite(n) || n < 1) throw new McpItemError("match_count must be a positive number.");
    matchCount = Math.min(Math.floor(n), MAX_LIMIT);
  }
  const supabase = supabaseAdmin();
  const { data: similarRows, error } = await supabase.rpc("find_similar_to_item", {
    target_file_id: fileId,
    match_count: matchCount,
  });
  if (error) throw new McpItemError("Could not find similar items.", 502);
  const similar = similarRows ?? [];
  if (similar.length === 0) return [];
  const ids = similar.map((row) => text(row.file_id));
  const { data: itemsData, error: itemsError } = await supabase.from("items").select(RAW_SELECT).in("file_id", ids);
  if (itemsError) throw new McpItemError("Could not load similar items.", 502);
  const byId = new Map(
    ((itemsData ?? []) as unknown as RawRow[]).map((row) => [text(row.file_id), row]),
  );
  const similarityById = new Map(similar.map((row) => [text(row.file_id), Number(row.similarity)]));
  const ordered = ids.map((id) => byId.get(id)).filter(Boolean) as RawRow[];
  const signed = await signPaths(
    ordered.map((r) => ({ file_id: text(r.file_id), thumb: thumbnailStoragePath(r) || undefined })),
  );
  return ordered.map((r) => {
    const base = attachUrls(r, signed) as SafeItem;
    return { ...base, similarity: similarityById.get(text(r.file_id)) ?? 0 };
  });
}