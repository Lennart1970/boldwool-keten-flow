import { SHEET_TITLE, columnsFor } from "../../../lib/columns";
import { errorResponse, guardWrite, json, readJson, viewerSub } from "../../../lib/http";
import {
  appendRow,
  downloadWorkbook,
  ensureSession,
  normalizeValues,
  openWorkbook,
  optionsFromRows,
  updateRow,
} from "../../../lib/workbook";
import { WorkbookError } from "../../../lib/xlsx";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const sub = await viewerSub(request);
  if (sub instanceof Response) return sub;
  const url = new URL(request.url);
  try {
    if (url.searchParams.get("download") === "1") {
      const file = await downloadWorkbook(sub);
      return new Response(new Uint8Array(file.buffer), {
        headers: {
          "cache-control": "private, no-store",
          "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "content-disposition": `attachment; filename="${file.fileName.replace(/"/g, "")}"`,
        },
      });
    }
    const session = await ensureSession(sub);
    return json({
      tab: SHEET_TITLE,
      fileName: session.fileName,
      headers: session.headers,
      columns: columnsFor(session.headers),
      rows: session.rows,
      options: optionsFromRows(session.headers, session.rows),
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  const sub = await guardWrite(request);
  if (sub instanceof Response) return sub;
  try {
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const file = form.get("workbook");
      if (!(file instanceof File)) throw new WorkbookError("Choose an .xlsx workbook.");
      const buffer = Buffer.from(await file.arrayBuffer());
      const session = await openWorkbook(sub, buffer, file.name);
      return json({
        tab: SHEET_TITLE,
        fileName: session.fileName,
        headers: session.headers,
        columns: columnsFor(session.headers),
        rows: session.rows,
        options: optionsFromRows(session.headers, session.rows),
      });
    }
    const body = (await readJson(request)) as { values?: unknown };
    const session = await ensureSession(sub);
    const values = normalizeValues(session.headers, body.values);
    const row = await appendRow(sub, values);
    return json({ row }, 201);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: Request) {
  const sub = await guardWrite(request);
  if (sub instanceof Response) return sub;
  try {
    const body = (await readJson(request)) as {
      rowNumber?: unknown;
      fileId?: unknown;
      values?: unknown;
    };
    const session = await ensureSession(sub);
    const rowNumber = typeof body.rowNumber === "number" ? body.rowNumber : Number(body.rowNumber);
    const fileId = body.fileId == null ? "" : String(body.fileId);
    const values = normalizeValues(session.headers, body.values);
    const row = await updateRow(sub, rowNumber, fileId, values);
    return json({ row });
  } catch (error) {
    return errorResponse(error);
  }
}
