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

export const CATEGORY_TEST = "test";
export const CATEGORY_ARCHIVE = "archive";
export const TOPIC_TEST = "test";
export const TOPIC_BODYWARMER = "Bodywarmer";
export const TOPIC_ARNHEM = "arnhem";

export function categoryChoices(options: string[] | undefined, current = ""): string[] {
  const set = new Set((options ?? []).filter(Boolean));
  set.add(CATEGORY_TEST);
  set.add(CATEGORY_ARCHIVE);
  if (current) set.add(current);
  return [...set].sort((a, b) => {
    if (a === CATEGORY_ARCHIVE) return 1;
    if (b === CATEGORY_ARCHIVE) return -1;
    return a.localeCompare(b);
  });
}

export function topicChoices(options: string[] | undefined, current = ""): string[] {
  const set = new Set((options ?? []).filter(Boolean));
  set.add(TOPIC_TEST);
  set.add(TOPIC_BODYWARMER);
  set.add(TOPIC_ARNHEM);
  if (current) set.add(current);
  return [...set].sort((a, b) => a.localeCompare(b));
}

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
