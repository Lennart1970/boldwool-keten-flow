import sharp from "sharp";
import { heicToJpeg, isHeicFile } from "./heic";
import { WorkbookError } from "./errors";
import { supabaseAdmin } from "./supabase-admin";

export const LOW_RES_MAX_EDGE = 480;
export const LOW_RES_JPEG_QUALITY = 72;
export const LOW_RES_PREFIX = "_lowres/";
export const LOW_RES_BATCH_MAX = 25;
export const LOW_RES_SOURCE_MAX_BYTES = 50 * 1024 * 1024;

const FILE_ID = /^[A-Za-z0-9_-]{10,128}$/;
const STORAGE_BUCKET = "boldwool-files";
const IMAGE_NAME = /\.(png|jpe?g|gif|webp|heif|heic|bmp|svg|tif|tiff)$/i;

type ItemImageRecord = {
  file_id: string;
  name: string | null;
  mime_type: string | null;
  category: string | null;
  storage_bucket: string | null;
  storage_path: string | null;
  storage_mime_type: string | null;
  storage_size_bytes: number | null;
  low_res_path?: string | null;
  low_res_mime_type?: string | null;
};

export type LowResStatus = {
  schemaReady: boolean;
  storedImages: number;
  withLowRes: number;
  pending: number;
};

export type LowResBatchResult = {
  schemaReady: boolean;
  dryRun: boolean;
  limit: number;
  storedImages: number;
  withLowRes: number;
  pending: number;
  attempted: number;
  generated: number;
  skipped: number;
  failed: number;
};

let schemaReadyCache: boolean | null = null;

function text(value: string | null | undefined): string {
  return value ?? "";
}

export function lowResObjectPath(fileId: string): string {
  if (!FILE_ID.test(fileId)) throw new WorkbookError("That file id is not valid.");
  return `${LOW_RES_PREFIX}${fileId}.jpg`;
}

export function isSafeLowResPath(fileId: string, path: string, originalPath: string): boolean {
  const cleaned = path.trim();
  if (!FILE_ID.test(fileId) || !cleaned) return false;
  if (cleaned.includes("..") || cleaned.startsWith("/") || cleaned.includes("\\")) return false;
  if (cleaned === originalPath) return false;
  return cleaned === lowResObjectPath(fileId);
}

function storedOriginalPath(record: ItemImageRecord): string {
  const bucket = text(record.storage_bucket).trim();
  const path = text(record.storage_path).trim();
  if (bucket !== STORAGE_BUCKET || !path || path.includes("..") || path.startsWith("/")) return "";
  return path;
}

function imageMime(record: ItemImageRecord): string {
  return (text(record.storage_mime_type) || text(record.mime_type)).trim().toLowerCase();
}

export function isStoredImageRecord(record: ItemImageRecord): boolean {
  if (!storedOriginalPath(record)) return false;
  const mime = imageMime(record);
  const name = text(record.name);
  const category = text(record.category);
  return mime.startsWith("image/") || category === "image" || IMAGE_NAME.test(name);
}

function missingLowResColumn(error: { message?: string; code?: string } | null): boolean {
  const message = (error?.message ?? "").toLowerCase();
  return error?.code === "PGRST204" || error?.code === "42703" || message.includes("low_res_");
}

export async function lowResSchemaReady(): Promise<boolean> {
  if (schemaReadyCache !== null) return schemaReadyCache;
  const supabase = supabaseAdmin();
  const { error } = await supabase.from("items").select("low_res_path").limit(1);
  if (!error) {
    schemaReadyCache = true;
    return true;
  }
  if (missingLowResColumn(error)) {
    return false;
  }
  throw new WorkbookError("Could not check low-resolution image columns.", 502);
}

async function rasterSource(bytes: Buffer, mimeType: string, name: string): Promise<Buffer> {
  if (isHeicFile(mimeType, name, bytes)) {
    try {
      return await heicToJpeg(bytes);
    } catch {
      throw new WorkbookError("The HEIC image could not be read.", 422);
    }
  }
  return bytes;
}

export async function makeLowResJpeg(bytes: Buffer, mimeType: string, name: string): Promise<Buffer> {
  if (bytes.length === 0) throw new WorkbookError("The stored image is empty.", 422);
  if (bytes.length > LOW_RES_SOURCE_MAX_BYTES) {
    throw new WorkbookError("The stored image is too large to resize.", 413);
  }
  const source = await rasterSource(bytes, mimeType, name);
  try {
    return await sharp(source, { failOn: "none", animated: false })
      .rotate()
      .resize({
        width: LOW_RES_MAX_EDGE,
        height: LOW_RES_MAX_EDGE,
        fit: "inside",
        withoutEnlargement: true,
      })
      .jpeg({ quality: LOW_RES_JPEG_QUALITY, mozjpeg: true })
      .toBuffer();
  } catch {
    throw new WorkbookError("The stored image could not be resized.", 422);
  }
}

async function loadImageRecord(fileId: string): Promise<ItemImageRecord | null> {
  if (!FILE_ID.test(fileId)) throw new WorkbookError("That file id is not valid.");
  const supabase = supabaseAdmin();
  const ready = await lowResSchemaReady();
  const select = ready
    ? "file_id, name, mime_type, category, storage_bucket, storage_path, storage_mime_type, storage_size_bytes, low_res_path, low_res_mime_type"
    : "file_id, name, mime_type, category, storage_bucket, storage_path, storage_mime_type, storage_size_bytes";
  const { data, error } = await supabase.from("items").select(select).eq("file_id", fileId).maybeSingle();
  if (error) throw new WorkbookError("Could not load that file from Supabase.", 502);
  return (data as unknown as ItemImageRecord | null) ?? null;
}

export async function readStoredLowRes(fileId: string): Promise<{ bytes: Buffer; mimeType: string } | null> {
  const record = await loadImageRecord(fileId);
  if (!record) return null;
  const originalPath = storedOriginalPath(record);
  const path = text(record.low_res_path).trim();
  if (!originalPath || !isSafeLowResPath(fileId, path, originalPath)) return null;
  const supabase = supabaseAdmin();
  const downloaded = await supabase.storage.from(STORAGE_BUCKET).download(path);
  if (downloaded.error || !downloaded.data) return null;
  const bytes = Buffer.from(await downloaded.data.arrayBuffer());
  if (bytes.length === 0) return null;
  const mimeType = text(record.low_res_mime_type).startsWith("image/") ? text(record.low_res_mime_type) : "image/jpeg";
  return { bytes, mimeType };
}

export async function countLowResStatus(): Promise<LowResStatus> {
  const ready = await lowResSchemaReady();
  const supabase = supabaseAdmin();
  const pageSize = 1000;
  let storedImages = 0;
  let withLowRes = 0;
  for (let from = 0; ; from += pageSize) {
    const select = ready
      ? "file_id, name, mime_type, category, storage_bucket, storage_path, storage_mime_type, storage_size_bytes, low_res_path"
      : "file_id, name, mime_type, category, storage_bucket, storage_path, storage_mime_type, storage_size_bytes";
    const { data, error } = await supabase
      .from("items")
      .select(select)
      .eq("storage_bucket", STORAGE_BUCKET)
      .not("storage_path", "is", null)
      .order("file_id", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw new WorkbookError("Could not count stored images.", 502);
    const page = (data ?? []) as unknown as ItemImageRecord[];
    for (const record of page) {
      if (!isStoredImageRecord(record)) continue;
      storedImages += 1;
      if (ready && isSafeLowResPath(text(record.file_id), text(record.low_res_path), storedOriginalPath(record))) {
        withLowRes += 1;
      }
    }
    if (page.length < pageSize) break;
  }
  return {
    schemaReady: ready,
    storedImages,
    withLowRes,
    pending: storedImages - withLowRes,
  };
}

async function pendingImageIds(limit: number): Promise<string[]> {
  const supabase = supabaseAdmin();
  const pageSize = 1000;
  const ids: string[] = [];
  for (let from = 0; ids.length < limit; from += pageSize) {
    const { data, error } = await supabase
      .from("items")
      .select("file_id, name, mime_type, category, storage_bucket, storage_path, storage_mime_type, storage_size_bytes, low_res_path")
      .eq("storage_bucket", STORAGE_BUCKET)
      .not("storage_path", "is", null)
      .order("file_id", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw new WorkbookError("Could not load stored images.", 502);
    const page = (data ?? []) as unknown as ItemImageRecord[];
    for (const record of page) {
      if (!isStoredImageRecord(record)) continue;
      const fileId = text(record.file_id);
      if (isSafeLowResPath(fileId, text(record.low_res_path), storedOriginalPath(record))) continue;
      ids.push(fileId);
      if (ids.length >= limit) break;
    }
    if (page.length < pageSize) break;
  }
  return ids;
}

async function downloadOriginal(path: string): Promise<Buffer> {
  const supabase = supabaseAdmin();
  const downloaded = await supabase.storage.from(STORAGE_BUCKET).download(path);
  if (downloaded.error || !downloaded.data) {
    throw new WorkbookError("Could not read the stored file.", 502);
  }
  const bytes = Buffer.from(await downloaded.data.arrayBuffer());
  if (bytes.length === 0) throw new WorkbookError("The stored image is empty.", 422);
  return bytes;
}

async function objectExists(path: string): Promise<boolean> {
  const supabase = supabaseAdmin();
  const downloaded = await supabase.storage.from(STORAGE_BUCKET).download(path);
  return !downloaded.error && Boolean(downloaded.data);
}

export async function generateLowResForFile(fileId: string): Promise<"generated" | "skipped"> {
  if (!(await lowResSchemaReady())) {
    throw new WorkbookError("Low-resolution columns are not in the database yet.", 503);
  }
  const record = await loadImageRecord(fileId);
  if (!record || !isStoredImageRecord(record)) return "skipped";
  const originalPath = storedOriginalPath(record);
  const destPath = lowResObjectPath(fileId);
  if (!originalPath || destPath === originalPath) return "skipped";
  if (isSafeLowResPath(fileId, text(record.low_res_path), originalPath) && (await objectExists(destPath))) {
    return "skipped";
  }

  const size = record.storage_size_bytes ?? 0;
  if (size > LOW_RES_SOURCE_MAX_BYTES) {
    throw new WorkbookError("The stored image is too large to resize.", 413);
  }

  let jpeg: Buffer;
  if (await objectExists(destPath)) {
    const existing = await supabaseAdmin().storage.from(STORAGE_BUCKET).download(destPath);
    if (existing.error || !existing.data) throw new WorkbookError("Could not read the existing low-resolution image.", 502);
    jpeg = Buffer.from(await existing.data.arrayBuffer());
  } else {
    const original = await downloadOriginal(originalPath);
    jpeg = await makeLowResJpeg(original, imageMime(record), text(record.name));
    const uploaded = await supabaseAdmin().storage.from(STORAGE_BUCKET).upload(destPath, jpeg, {
      contentType: "image/jpeg",
      upsert: false,
    });
    if (uploaded.error) {
      if (await objectExists(destPath)) {
        // Another run stored the derivative first. Keep that object and record it.
      } else {
        throw new WorkbookError("Could not store the low-resolution image.", 502);
      }
    }
  }

  const { error } = await supabaseAdmin()
    .from("items")
    .update({
      low_res_path: destPath,
      low_res_mime_type: "image/jpeg",
      low_res_size_bytes: jpeg.length,
      low_res_generated_at: new Date().toISOString(),
    })
    .eq("file_id", fileId);
  if (error) throw new WorkbookError("Could not record the low-resolution image.", 502);
  return "generated";
}

export async function generateLowResBatch(options: { limit?: number; dryRun?: boolean }): Promise<LowResBatchResult> {
  const dryRun = options.dryRun !== false;
  const requested = Number(options.limit ?? 10);
  const limit = Number.isInteger(requested) ? Math.min(Math.max(requested, 1), LOW_RES_BATCH_MAX) : 10;
  const status = await countLowResStatus();
  if (dryRun || !status.schemaReady) {
    return {
      ...status,
      dryRun: true,
      limit,
      attempted: dryRun ? Math.min(limit, status.pending) : 0,
      generated: 0,
      skipped: 0,
      failed: 0,
    };
  }

  const ids = await pendingImageIds(limit);
  let generated = 0;
  let skipped = 0;
  let failed = 0;
  for (const fileId of ids) {
    try {
      const result = await generateLowResForFile(fileId);
      if (result === "generated") generated += 1;
      else skipped += 1;
    } catch {
      failed += 1;
    }
  }
  const after = await countLowResStatus();
  return {
    ...after,
    dryRun: false,
    limit,
    attempted: ids.length,
    generated,
    skipped,
    failed,
  };
}
