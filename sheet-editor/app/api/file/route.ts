import { errorResponse, viewerSub } from "../../../lib/http";
import { fileResponseMime, readStoredFile, WorkbookError } from "../../../lib/items";

export const dynamic = "force-dynamic";

function downloadName(name: string): string {
  const cleaned = name.replace(/["\\\r\n]/g, "_").trim();
  return cleaned || "file";
}

export async function GET(request: Request) {
  const sub = await viewerSub(request);
  if (sub instanceof Response) return sub;
  try {
    const fileId = new URL(request.url).searchParams.get("file_id")?.trim() ?? "";
    if (!fileId) throw new WorkbookError("File id is missing.");
    const file = await readStoredFile(fileId);
    if (!file) {
      throw new WorkbookError("That file is not stored in Supabase.", 404);
    }
    const mimeType = fileResponseMime(file.mimeType);
    return new Response(new Uint8Array(file.bytes), {
      headers: {
        "cache-control": "private, no-store",
        "content-type": mimeType,
        "content-disposition": `inline; filename="${downloadName(file.name)}"`,
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
