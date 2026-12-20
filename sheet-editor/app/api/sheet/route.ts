import { guard, errorResponse, json, readJson } from "../../../lib/http";
import { appendRow, loadSheet, normalizeValues, optionsFromRows, updateRow } from "../../../lib/sheets";
import { SHEET_TITLE, SHEET_URL } from "../../../lib/columns";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  try {
    const sheet = await loadSheet();
    return json({
      tab: SHEET_TITLE,
      sheetUrl: SHEET_URL,
      headers: sheet.headers,
      rows: sheet.rows,
      options: optionsFromRows(sheet.rows),
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  const denied = await guard(request, true);
  if (denied) return denied;
  try {
    const body = (await readJson(request)) as { values?: unknown };
    const values = normalizeValues(body.values);
    const row = await appendRow(values);
    return json({ row }, 201);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: Request) {
  const denied = await guard(request, true);
  if (denied) return denied;
  try {
    const body = (await readJson(request)) as {
      rowNumber?: unknown;
      fileId?: unknown;
      values?: unknown;
    };
    const rowNumber = typeof body.rowNumber === "number" ? body.rowNumber : Number(body.rowNumber);
    const fileId = body.fileId == null ? "" : String(body.fileId);
    const values = normalizeValues(body.values);
    const row = await updateRow(rowNumber, fileId, values);
    return json({ row });
  } catch (error) {
    return errorResponse(error);
  }
}
