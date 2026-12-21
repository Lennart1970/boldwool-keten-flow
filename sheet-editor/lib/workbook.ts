import { readFile } from "node:fs/promises";
import { kindFor, type SheetRow } from "./columns";
import { WorkbookError, assertXlsx, readWorkbook, writeWorkbook } from "./xlsx";

export { WorkbookError };

type Session = {
  original: Buffer;
  current: Buffer;
  headers: string[];
  rows: SheetRow[];
  fileName: string;
};

const sessions = new Map<string, Session>();

function sessionKey(sub: string): string {
  return sub || "local";
}

async function loadBuffer(key: string, buffer: Buffer, fileName: string): Promise<Session> {
  assertXlsx(buffer);
  const parsed = await readWorkbook(buffer);
  const session: Session = {
    original: buffer,
    current: buffer,
    headers: parsed.headers,
    rows: parsed.rows,
    fileName,
  };
  sessions.set(key, session);
  return session;
}

export async function ensureSession(sub: string): Promise<Session> {
  const key = sessionKey(sub);
  const existing = sessions.get(key);
  if (existing) return existing;
  const path = process.env.WORKBOOK_PATH;
  if (!path) {
    throw new WorkbookError("Open the Excel workbook to load its rows.", 409);
  }
  const buffer = await readFile(path);
  return loadBuffer(key, buffer, "00_Index_All_Flat.xlsx");
}

export async function openWorkbook(sub: string, buffer: Buffer, fileName: string): Promise<Session> {
  return loadBuffer(sessionKey(sub), buffer, fileName || "00_Index_All_Flat.xlsx");
}

export function optionsFromRows(headers: string[], rows: SheetRow[]): Record<string, string[]> {
  const options: Record<string, string[]> = {};
  for (const header of headers) {
    if (kindFor(header) !== "choice") continue;
    const set = new Set<string>();
    for (const row of rows) {
      const value = row.values[header];
      if (value) set.add(value);
    }
    if (header === "category" || header === "topic") set.add("test");
    options[header] = [...set].sort((a, b) => a.localeCompare(b));
  }
  return options;
}

export function normalizeValues(headers: string[], input: unknown): Record<string, string> {
  if (!input || typeof input !== "object") {
    throw new WorkbookError("Row values are required.");
  }
  const source = input as Record<string, unknown>;
  const values: Record<string, string> = {};
  for (const header of headers) {
    const raw = source[header];
    values[header] = raw == null ? "" : String(raw).trim();
  }
  if (headers.includes("name") && !values.name) {
    throw new WorkbookError("name is required.");
  }
  if (values.size_bytes && values.size_bytes.length > 40) {
    throw new WorkbookError("size_bytes is too long.");
  }
  if (values.modified_date && !/^\d{4}-\d{2}-\d{2}$/.test(values.modified_date)) {
    throw new WorkbookError("modified_date must be YYYY-MM-DD.");
  }
  if (values.url && !/^https?:\/\//i.test(values.url)) {
    throw new WorkbookError("url must start with http:// or https://.");
  }
  for (const header of headers) {
    if (values[header].startsWith("=") || values[header].startsWith("+")) {
      throw new WorkbookError(`${header} cannot start with a formula character.`);
    }
  }
  return values;
}

async function persist(session: Session): Promise<void> {
  session.rows = session.rows.map((row, index) => ({ ...row, rowNumber: index + 2 }));
  session.current = await writeWorkbook(session.original, session.headers, session.rows);
}

export async function updateRow(
  sub: string,
  rowNumber: number,
  expectedFileId: string,
  values: Record<string, string>,
): Promise<SheetRow> {
  const session = await ensureSession(sub);
  const index = session.rows.findIndex((row) => row.rowNumber === rowNumber);
  if (index < 0) throw new WorkbookError("That row is no longer in the workbook. Reload and try again.", 409);
  const current = session.rows[index];
  if ((current.values.file_id ?? "") !== expectedFileId) {
    throw new WorkbookError("That row changed. Reload and try again.", 409);
  }
  session.rows[index] = { rowNumber, values };
  await persist(session);
  return session.rows[index];
}

export async function appendRow(sub: string, values: Record<string, string>): Promise<SheetRow> {
  const session = await ensureSession(sub);
  const rowNumber = (session.rows.at(-1)?.rowNumber ?? 1) + 1;
  session.rows.push({ rowNumber, values });
  await persist(session);
  return session.rows[session.rows.length - 1];
}

export async function downloadWorkbook(sub: string): Promise<{ buffer: Buffer; fileName: string }> {
  const session = await ensureSession(sub);
  return { buffer: session.current, fileName: session.fileName };
}
