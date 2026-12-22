import { errorResponse, viewerSub } from "../../../lib/http";
import { heicToJpeg, isHeicFile } from "../../../lib/heic";
import { itemAt, readStoredFile, readStoredPreview, WorkbookError } from "../../../lib/items";
import { readStoredLowRes } from "../../../lib/low-res";

export const dynamic = "force-dynamic";

function isImageRow(values: Record<string, string>): boolean {
  const mime = values.mime_type ?? "";
  const name = values.name ?? "";
  const category = values.category ?? "";
  return mime.startsWith("image/") || category === "image" || /\.(png|jpe?g|gif|webp|heif|heic|bmp|svg)$/i.test(name);
}

function previewableImage(mimeType: string): boolean {
  return mimeType.startsWith("image/") && mimeType !== "image/heif" && mimeType !== "image/heic";
}

function imageResponse(bytes: Buffer, mimeType: string): Response {
  return new Response(new Uint8Array(bytes), {
    headers: {
      "cache-control": "private, no-store",
      "content-type": mimeType,
      "x-content-type-options": "nosniff",
    },
  });
}

async function lowResResponse(fileId: string): Promise<Response | null> {
  if (!fileId) return null;
  try {
    const lowRes = await readStoredLowRes(fileId);
    if (!lowRes) return null;
    return imageResponse(lowRes.bytes, lowRes.mimeType);
  } catch {
    return null;
  }
}

async function previewForFile(fileId: string, values: Record<string, string>, stored: boolean): Promise<Response> {
  if (stored && fileId) {
    const file = await readStoredFile(fileId);
    if (file && isHeicFile(file.mimeType, file.name || values.name || "", file.bytes)) {
      try {
        return imageResponse(await heicToJpeg(file.bytes), "image/jpeg");
      } catch {
        throw new WorkbookError("Preview unavailable. The HEIC image could not be read.", 404);
      }
    }
    if (file && previewableImage(file.mimeType)) {
      return imageResponse(file.bytes, file.mimeType);
    }
  }
  const preview = await readStoredPreview(fileId);
  if (!preview) {
    throw new WorkbookError("Preview unavailable. The image may be private or the link did not load.", 404);
  }
  return imageResponse(preview.bytes, preview.mimeType);
}

export async function GET(request: Request) {
  const sub = await viewerSub(request);
  if (sub instanceof Response) return sub;
  try {
    const params = new URL(request.url).searchParams;
    const wantThumb = params.get("size") === "thumb";
    const fileIdParam = params.get("file_id")?.trim() ?? "";
    if (fileIdParam) {
      if (wantThumb) {
        const thumb = await lowResResponse(fileIdParam);
        if (thumb) return thumb;
      }
      const file = await readStoredFile(fileIdParam);
      if (!file) throw new WorkbookError("That file is not stored in Supabase.", 404);
      if (isHeicFile(file.mimeType, file.name, file.bytes)) {
        return imageResponse(await heicToJpeg(file.bytes), "image/jpeg");
      }
      if (previewableImage(file.mimeType)) return imageResponse(file.bytes, file.mimeType);
      throw new WorkbookError("No image preview for that file.", 404);
    }
    const rowNumber = Number(params.get("row"));
    if (!Number.isInteger(rowNumber) || rowNumber < 1) {
      throw new WorkbookError("Preview row is missing.");
    }
    const row = await itemAt(rowNumber);
    if (!isImageRow(row.values)) {
      throw new WorkbookError("No image preview for that row.", 404);
    }
    const fileId = row.values.file_id ?? "";
    if (wantThumb) {
      const thumb = await lowResResponse(fileId);
      if (thumb) return thumb;
    }
    return previewForFile(fileId, row.values, Boolean(row.stored));
  } catch (error) {
    return errorResponse(error);
  }
}
