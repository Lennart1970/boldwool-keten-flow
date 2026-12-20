export const SPREADSHEET_ID = "1eIVymSqY3IyRLMQKJmrLndfO5cJkLF713a8jODnrBIA";
export const SHEET_GID = 1737466784;
export const SHEET_TITLE = "00_Index_All_Flat";
export const SHEET_URL =
  "https://docs.google.com/spreadsheets/d/1eIVymSqY3IyRLMQKJmrLndfO5cJkLF713a8jODnrBIA/edit?gid=1737466784#gid=1737466784";

export const HEADERS = [
  "name",
  "file_id",
  "url",
  "category",
  "mime_type",
  "size_bytes",
  "modified_date",
  "original_folder",
  "original_path",
  "summary",
  "topic",
  "has_people",
  "orientation",
  "quality",
  "tags",
  "usage_status",
  "wool",
] as const;

export type Header = (typeof HEADERS)[number];

export type FieldKind = "text" | "url" | "number" | "date" | "multiline" | "choice";

export type Column = {
  key: Header;
  kind: FieldKind;
  quick?: boolean;
};

export const COLUMNS: Column[] = [
  { key: "name", kind: "text" },
  { key: "file_id", kind: "text" },
  { key: "url", kind: "url" },
  { key: "category", kind: "choice", quick: true },
  { key: "mime_type", kind: "choice" },
  { key: "size_bytes", kind: "number" },
  { key: "modified_date", kind: "date" },
  { key: "original_folder", kind: "choice" },
  { key: "original_path", kind: "text" },
  { key: "summary", kind: "multiline" },
  { key: "topic", kind: "choice", quick: true },
  { key: "has_people", kind: "choice", quick: true },
  { key: "orientation", kind: "choice" },
  { key: "quality", kind: "choice", quick: true },
  { key: "tags", kind: "text" },
  { key: "usage_status", kind: "choice", quick: true },
  { key: "wool", kind: "choice", quick: true },
];

export const FILTER_KEYS: Header[] = [
  "wool",
  "topic",
  "quality",
  "usage_status",
  "category",
  "has_people",
];

export type SheetRow = {
  rowNumber: number;
  values: Record<Header, string>;
};

export function emptyValues(): Record<Header, string> {
  return Object.fromEntries(HEADERS.map((key) => [key, ""])) as Record<Header, string>;
}

export function rowFromCells(rowNumber: number, cells: unknown[]): SheetRow {
  const values = emptyValues();
  HEADERS.forEach((key, index) => {
    const cell = cells[index];
    values[key] = cell == null ? "" : String(cell);
  });
  return { rowNumber, values };
}

export function cellsFromValues(values: Record<Header, string>): string[] {
  return HEADERS.map((key) => values[key] ?? "");
}
