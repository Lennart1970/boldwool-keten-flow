export const SHEET_TITLE = "Boldwool Content Index";

export const KNOWN_KINDS: Record<string, "text" | "url" | "number" | "date" | "multiline" | "choice"> = {
  name: "text",
  file_id: "text",
  url: "url",
  category: "choice",
  mime_type: "choice",
  size_bytes: "text",
  modified_date: "date",
  original_folder: "choice",
  original_path: "text",
  summary: "multiline",
  topic: "choice",
  has_people: "choice",
  orientation: "choice",
  quality: "choice",
  tags: "text",
  usage_status: "choice",
  wool: "choice",
};

export const FILTER_KEYS = [
  "wool",
  "topic",
  "quality",
  "usage_status",
  "category",
  "has_people",
];

export const QUICK_KEYS = ["category", "topic", "has_people", "quality", "usage_status", "wool"];

export type FieldKind = "text" | "url" | "number" | "date" | "multiline" | "choice";

export type Column = {
  key: string;
  kind: FieldKind;
  quick?: boolean;
};

export type SheetRow = {
  rowNumber: number;
  values: Record<string, string>;
  stored?: boolean;
  fileMime?: string;
};

export function kindFor(key: string): FieldKind {
  return KNOWN_KINDS[key] ?? "text";
}

export function columnsFor(headers: string[]): Column[] {
  return headers.map((key) => ({
    key,
    kind: kindFor(key),
    quick: QUICK_KEYS.includes(key),
  }));
}

export function emptyValues(headers: string[]): Record<string, string> {
  return Object.fromEntries(headers.map((key) => [key, ""]));
}
