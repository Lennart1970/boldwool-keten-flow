import { columnsFor } from "../../../lib/columns";
import { errorResponse, guardWrite, json, readJson, viewerSub } from "../../../lib/http";
import {
  ITEM_HEADERS,
  appendItem,
  loadItems,
  normalizeValues,
  optionsFromRows,
  updateItem,
  WorkbookError,
} from "../../../lib/items";

export const dynamic = "force-dynamic";

const SOURCE = "Boldwool Content Index";

function payload(rows: Awaited<ReturnType<typeof loadItems>>) {
  const headers = [...ITEM_HEADERS];
  return {
    tab: SOURCE,
    fileName: SOURCE,
    headers,
    columns: columnsFor(headers),
    rows,
    options: optionsFromRows(headers, rows),
  };
}

export async function GET(request: Request) {
  const sub = await viewerSub(request);
  if (sub instanceof Response) return sub;
  try {
    const rows = await loadItems();
    return json(payload(rows));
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
      throw new WorkbookError("This editor loads rows from Supabase. A workbook upload is not used.");
    }
    const body = (await readJson(request)) as { values?: unknown };
    const values = normalizeValues([...ITEM_HEADERS], body.values);
    const row = await appendItem(values);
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
      fileId?: unknown;
      values?: unknown;
    };
    const fileId = body.fileId == null ? "" : String(body.fileId);
    const values = normalizeValues([...ITEM_HEADERS], body.values);
    const row = await updateItem(fileId, values);
    return json({ row });
  } catch (error) {
    return errorResponse(error);
  }
}
