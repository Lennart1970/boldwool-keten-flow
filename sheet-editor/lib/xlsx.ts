import JSZip from "jszip";
import { SHEET_TITLE, emptyValues, type SheetRow } from "./columns";

const MAIN_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

export class WorkbookError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export type WorkbookData = {
  headers: string[];
  rows: SheetRow[];
};

function decodeXml(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function encodeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function colLetters(index: number): string {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function colIndex(letters: string): number {
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function excelSerialToIso(serial: number): string {
  const ms = Date.UTC(1899, 11, 30) + Math.round(serial) * 86_400_000;
  const date = new Date(ms);
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function normalizeDate(value: string): string {
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
  if (/^\d+(\.\d+)?$/.test(trimmed)) return excelSerialToIso(Number(trimmed));
  return trimmed;
}

function textNodes(xml: string): string {
  const parts = [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((match) => decodeXml(match[1] ?? ""));
  return parts.join("");
}

function parseSharedStrings(xml: string | undefined): string[] {
  if (!xml) return [];
  return [...xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((match) => textNodes(match[1] ?? ""));
}

function attr(tag: string, name: string): string | undefined {
  const match = tag.match(new RegExp(`\\b${name}="([^"]*)"`));
  return match?.[1];
}

function cellValue(cellXml: string, shared: string[], header: string): string {
  const open = cellXml.match(/^<c\b[^>]*>/)?.[0] ?? "";
  const type = attr(open, "t") ?? "";
  if (type === "inlineStr") return textNodes(cellXml);
  const raw = cellXml.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/)?.[1];
  if (raw == null) return "";
  const decoded = decodeXml(raw);
  if (type === "s") return shared[Number(decoded)] ?? "";
  if (type === "b") return decoded === "1" ? "TRUE" : "FALSE";
  if (header === "modified_date") return normalizeDate(decoded);
  if (header === "size_bytes" && /^\d+(\.0+)?$/.test(decoded)) return String(Math.trunc(Number(decoded)));
  return decoded;
}

async function sheetPath(zip: JSZip): Promise<string> {
  const workbook = await zip.file("xl/workbook.xml")?.async("string");
  const rels = await zip.file("xl/_rels/workbook.xml.rels")?.async("string");
  if (!workbook || !rels) throw new WorkbookError("This file is not a readable Excel workbook.");
  const sheets = [...workbook.matchAll(/<sheet\b[^>]*>/g)].map((match) => match[0]);
  const wanted = sheets.find((tag) => attr(tag, "name") === SHEET_TITLE);
  if (!wanted) throw new WorkbookError(`The workbook has no tab named ${SHEET_TITLE}.`);
  const relId = attr(wanted, "r:id") ?? wanted.match(/\br:id="([^"]+)"/)?.[1];
  if (!relId) throw new WorkbookError("The workbook tab is missing its relationship id.");
  const rel = [...rels.matchAll(/<Relationship\b[^>]*>/g)]
    .map((match) => match[0])
    .find((tag) => attr(tag, "Id") === relId);
  const target = rel ? attr(rel, "Target") : undefined;
  if (!target) throw new WorkbookError("The workbook tab could not be located.");
  const cleaned = target.replace(/^\//, "");
  return cleaned.startsWith("xl/") ? cleaned : `xl/${cleaned}`;
}

export async function readWorkbook(buffer: Buffer): Promise<WorkbookData> {
  const zip = await JSZip.loadAsync(buffer);
  const path = await sheetPath(zip);
  const sheetXml = await zip.file(path)?.async("string");
  if (!sheetXml) throw new WorkbookError("The workbook tab is empty.");
  const shared = parseSharedStrings(await zip.file("xl/sharedStrings.xml")?.async("string"));
  const rowXmls = [...sheetXml.matchAll(/<row\b[^>]*>[\s\S]*?<\/row>/g)].map((match) => match[0]);
  if (rowXmls.length === 0) throw new WorkbookError("The workbook tab has no rows.");

  const headerCells = readRowCells(rowXmls[0], shared, []);
  const width = Math.max(0, ...headerCells.map((cell) => cell.index)) + 1;
  const headers = Array.from({ length: width }, (_, index) => headerCells.find((cell) => cell.index === index)?.value.trim() ?? "");
  if (!headers[0] || headers.some((header) => !header)) {
    throw new WorkbookError("The first row must contain column headers.");
  }

  const rows: SheetRow[] = [];
  for (const rowXml of rowXmls.slice(1)) {
    const rowNumber = Number(attr(rowXml.match(/^<row\b[^>]*>/)?.[0] ?? "", "r"));
    const cells = readRowCells(rowXml, shared, headers);
    const values = emptyValues(headers);
    for (const cell of cells) {
      const header = headers[cell.index];
      if (header) values[header] = cell.value;
    }
    if (headers.every((header) => !values[header])) continue;
    rows.push({ rowNumber: Number.isInteger(rowNumber) ? rowNumber : rows.length + 2, values });
  }
  return { headers, rows };
}

function readRowCells(rowXml: string, shared: string[], headers: string[]): Array<{ index: number; value: string }> {
  const cells: Array<{ index: number; value: string }> = [];
  for (const match of rowXml.matchAll(/<c\b[^>]*\/>|<c\b[^>]*>[\s\S]*?<\/c>/g)) {
    const cellXml = match[0];
    const ref = attr(cellXml.match(/^<c\b[^>]*>/)?.[0] ?? cellXml, "r") ?? "";
    const letters = ref.replace(/\d+/g, "");
    if (!letters) continue;
    const index = colIndex(letters);
    const header = headers[index] ?? "";
    cells.push({ index, value: cellValue(cellXml, shared, header) });
  }
  return cells;
}

function cellXml(ref: string, header: string, value: string): string {
  if (!value) return "";
  if (header === "size_bytes" && /^\d+$/.test(value)) {
    return `<c r="${ref}"><v>${value}</v></c>`;
  }
  const preserve = /^\s|\s$/.test(value) ? ' xml:space="preserve"' : "";
  return `<c r="${ref}" t="inlineStr"><is><t${preserve}>${encodeXml(value)}</t></is></c>`;
}

function rowXml(rowNumber: number, headers: string[], values: Record<string, string>): string {
  const cells = headers
    .map((header, index) => cellXml(`${colLetters(index)}${rowNumber}`, header, values[header] ?? ""))
    .join("");
  return `<row r="${rowNumber}">${cells}</row>`;
}

export async function writeWorkbook(original: Buffer, headers: string[], rows: SheetRow[]): Promise<Buffer> {
  const zip = await JSZip.loadAsync(original);
  const path = await sheetPath(zip);
  const sheetXml = await zip.file(path)?.async("string");
  if (!sheetXml) throw new WorkbookError("The workbook tab is empty.");
  const headerRow = rowXml(1, headers, Object.fromEntries(headers.map((header) => [header, header])));
  const dataRows = rows.map((row, index) => rowXml(index + 2, headers, row.values)).join("");
  const nextSheet = sheetXml.replace(/<sheetData\b[^>]*>[\s\S]*?<\/sheetData>/, `<sheetData>${headerRow}${dataRows}</sheetData>`);
  if (nextSheet === sheetXml && !sheetXml.includes("<sheetData")) {
    throw new WorkbookError("The workbook tab could not be updated.");
  }
  zip.file(path, nextSheet);
  const out = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  return Buffer.from(out);
}

export function assertXlsx(buffer: Buffer): void {
  if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    throw new WorkbookError("Upload an .xlsx workbook.");
  }
  if (buffer.length > 8_000_000) {
    throw new WorkbookError("The workbook is too large.", 413);
  }
}
