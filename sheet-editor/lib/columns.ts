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
  semsim_group: "choice",
};

export const FILTER_KEYS = [
  "wool",
  "topic",
  "quality",
  "usage_status",
  "category",
  "has_people",
  "semsim_group",
];

export const QUICK_KEYS = ["category", "topic", "has_people", "quality", "usage_status", "wool", "semsim_group"];

export const CATEGORY_TEST = "test";
export const CATEGORY_ARCHIVE = "archive";
export const TOPIC_TEST = "test";
export const TOPIC_BODYWARMER = "bodywarmer";
export const TOPIC_ARNHEM = "arnhem";
export const TOPIC_WOOLLEN_HAT = "woollen hat";
export const SEMSIM_GROUPS = [
  "Bodywarmers",
  "Felt textiles",
  "Graphics and posters",
  "Notes and orders",
  "People and farm",
  "Quote cards",
  "Raw wool",
  "Sneakers",
] as const;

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
  set.add(TOPIC_WOOLLEN_HAT);
  if (current) set.add(current);
  return [...set].sort((a, b) => a.localeCompare(b));
}

export function semsimChoices(options: string[] | undefined, current = ""): string[] {
  const set = new Set((options ?? []).filter(Boolean));
  for (const group of SEMSIM_GROUPS) set.add(group);
  if (current) set.add(current);
  return [...set].sort((a, b) => a.localeCompare(b));
}

export function isButtonChoice(key: string): boolean {
  return key === "category" || key === "topic" || key === "semsim_group";
}

export function buttonChoices(
  key: string,
  options: Record<string, string[]>,
  current = "",
): string[] {
  if (key === "topic") return topicChoices(options.topic, current);
  if (key === "semsim_group") return semsimChoices(options.semsim_group, current);
  return categoryChoices(options.category, current);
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

const MONTH_LABELS: Record<string, string> = {
  "01": "January",
  "02": "February",
  "03": "March",
  "04": "April",
  "05": "May",
  "06": "June",
  "07": "July",
  "08": "August",
  "09": "September",
  "10": "October",
  "11": "November",
  "12": "December",
};

export function modifiedDateParts(date: string): { year: string; month: string } | null {
  const match = /^(\d{4})-(\d{2})/.exec(date.trim());
  if (!match) return null;
  return { year: match[1], month: match[2] };
}

export function monthLabel(month: string): string {
  return MONTH_LABELS[month] ?? month;
}

/** Month and year from modified_date for card chips and labels. */
export function modifiedDateSummary(date: string): string | null {
  const parts = modifiedDateParts(date);
  if (!parts) return null;
  return `${monthLabel(parts.month)} ${parts.year}`;
}

export type ModifiedDateOptions = {
  years: string[];
  allMonths: string[];
  monthsByYear: Map<string, string[]>;
};

export function modifiedDateOptionsFromRows(rows: SheetRow[]): ModifiedDateOptions {
  const yearSet = new Set<string>();
  const monthSet = new Set<string>();
  const byYear = new Map<string, Set<string>>();
  for (const row of rows) {
    const parts = modifiedDateParts(row.values.modified_date ?? "");
    if (!parts) continue;
    yearSet.add(parts.year);
    monthSet.add(parts.month);
    const months = byYear.get(parts.year) ?? new Set<string>();
    months.add(parts.month);
    byYear.set(parts.year, months);
  }
  const monthsByYear = new Map<string, string[]>();
  for (const [year, months] of byYear) {
    monthsByYear.set(year, [...months].sort());
  }
  return {
    years: [...yearSet].sort((a, b) => b.localeCompare(a)),
    allMonths: [...monthSet].sort(),
    monthsByYear,
  };
}
