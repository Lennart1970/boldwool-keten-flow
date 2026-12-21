import { errorResponse, viewerSub } from "../../../lib/http";
import { itemAt, readStoredFile, readStoredPreview, WorkbookError } from "../../../lib/items";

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

export async function GET(request: Request) {
  const sub = await viewerSub(request);
  if (sub instanceof Response) return sub;
  try {
    const rowNumber = Number(new URL(request.url).searchParams.get("row"));
    if (!Number.isInteger(rowNumber) || rowNumber < 1) {
      throw new WorkbookError("Preview row is missing.");
    }
    const row = await itemAt(rowNumber);
    if (!isImageRow(row.values)) {
      throw new WorkbookError("No image preview for that row.", 404);
    }
    const fileId = row.values.file_id ?? "";
    if (row.stored && fileId) {
      const stored = await readStoredFile(fileId);
      if (stored && previewableImage(stored.mimeType)) {
        return new Response(new Uint8Array(stored.bytes), {
          headers: {
            "cache-control": "private, no-store",
            "content-type": stored.mimeType,
            "x-content-type-options": "nosniff",
          },
        });
      }
    }
    const preview = await readStoredPreview(fileId);
    if (!preview) {
      throw new WorkbookError("Preview unavailable. The image may be private or the link did not load.", 404);
    }
    return new Response(new Uint8Array(preview.bytes), {
      headers: {
        "cache-control": "private, no-store",
        "content-type": preview.mimeType,
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
