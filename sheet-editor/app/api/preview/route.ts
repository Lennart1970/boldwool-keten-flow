import { ensureSession } from "../../../lib/workbook";
import { errorResponse, viewerSub } from "../../../lib/http";
import { readPreview } from "../../../lib/preview-cache";
import { WorkbookError } from "../../../lib/xlsx";

export const dynamic = "force-dynamic";

function isImageRow(values: Record<string, string>): boolean {
  const mime = values.mime_type ?? "";
  const name = values.name ?? "";
  const category = values.category ?? "";
  return mime.startsWith("image/") || category === "image" || /\.(png|jpe?g|gif|webp|heif|heic|bmp|svg)$/i.test(name);
}

export async function GET(request: Request) {
  const sub = await viewerSub(request);
  if (sub instanceof Response) return sub;
  try {
    const rowNumber = Number(new URL(request.url).searchParams.get("row"));
    if (!Number.isInteger(rowNumber) || rowNumber < 2) {
      throw new WorkbookError("Preview row is missing.");
    }
    const session = await ensureSession(sub);
    const row = session.rows.find((item) => item.rowNumber === rowNumber);
    if (!row || !isImageRow(row.values)) {
      throw new WorkbookError("No image preview for that row.", 404);
    }
    const bytes = await readPreview(rowNumber);
    if (!bytes) {
      throw new WorkbookError("Preview unavailable. The image may be private or the link did not load.", 404);
    }
    return new Response(new Uint8Array(bytes), {
      headers: {
        "cache-control": "private, no-store",
        "content-type": "image/jpeg",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
