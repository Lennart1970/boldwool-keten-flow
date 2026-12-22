"use client";

import { useEffect, useMemo, useState } from "react";
import {
  FILTER_KEYS,
  categoryChoices,
  topicChoices,
  columnsFor,
  emptyValues,
  type Column,
  type SheetRow,
  modifiedDateOptionsFromRows,
  modifiedDateParts,
  modifiedDateSummary,
  monthLabel,
} from "../lib/columns";
import { FilePreviewButton, FilePreviewPanel } from "./file-preview";
import { ImagePreview, isImageRow } from "./image-preview";

type SheetPayload = {
  tab: string;
  fileName?: string;
  headers: string[];
  columns: Column[];
  rows: SheetRow[];
  options: Record<string, string[]>;
  error?: string;
};

const PAGE = 30;

function ChoiceButtons({
  label,
  value,
  choices,
  disabled,
  emptyLabel,
  onPick,
}: {
  label: string;
  value: string;
  choices: string[];
  disabled?: boolean;
  emptyLabel?: string;
  onPick: (value: string) => void;
}) {
  return (
    <div className="choice-buttons" role="group" aria-label={label}>
      {emptyLabel ? (
        <button
          type="button"
          aria-pressed={value === ""}
          disabled={disabled}
          onClick={() => onPick("")}
        >
          {emptyLabel}
        </button>
      ) : null}
      {choices.map((choice) => (
        <button
          key={choice}
          type="button"
          className={choice === "archive" ? "archive" : undefined}
          aria-pressed={value === choice}
          disabled={disabled}
          onClick={() => onPick(choice)}
        >
          {choice === "archive" ? "Archive" : choice}
        </button>
      ))}
    </div>
  );
}

function matches(
  row: SheetRow,
  headers: string[],
  query: string,
  filters: Record<string, string>,
  excluded: Record<string, string[]>,
  dateFilters: { year: string; month: string },
): boolean {
  if (query) {
    const hay = headers.map((key) => row.values[key] ?? "").join(" ").toLowerCase();
    if (!hay.includes(query)) return false;
  }
  for (const [key, wanted] of Object.entries(filters)) {
    if (wanted && row.values[key] !== wanted) return false;
  }
  for (const [key, hidden] of Object.entries(excluded)) {
    if (hidden.includes(row.values[key] ?? "")) return false;
  }
  if (dateFilters.year || dateFilters.month) {
    const parts = modifiedDateParts(row.values.modified_date ?? "");
    if (!parts) return false;
    if (dateFilters.year && parts.year !== dateFilters.year) return false;
    if (dateFilters.month && parts.month !== dateFilters.month) return false;
  }
  return true;
}

function ExcludeButtons({
  label,
  choices,
  excluded,
  onToggle,
}: {
  label: string;
  choices: string[];
  excluded: string[];
  onToggle: (value: string) => void;
}) {
  return (
    <div className="choice-buttons exclude" role="group" aria-label={`exclude ${label}`}>
      {choices.map((choice) => (
        <button
          key={choice}
          type="button"
          className={choice === "archive" ? "archive" : undefined}
          aria-pressed={excluded.includes(choice)}
          onClick={() => onToggle(choice)}
        >
          {choice === "archive" ? "Archive" : choice}
        </button>
      ))}
    </div>
  );
}

export default function HomePage() {
  const [headers, setHeaders] = useState<string[]>([]);
  const [columns, setColumns] = useState<Column[]>([]);
  const [rows, setRows] = useState<SheetRow[]>([]);
  const [options, setOptions] = useState<Record<string, string[]>>({});
  const [fileName, setFileName] = useState("");
  const [tab, setTab] = useState("Boldwool Content Index");
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [dateFilters, setDateFilters] = useState({ year: "", month: "" });
  const [excluded, setExcluded] = useState<Record<string, string[]>>({});
  const [visible, setVisible] = useState(PAGE);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editor, setEditor] = useState<{ mode: "edit" | "add"; row?: SheetRow } | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<SheetRow | null>(null);

  function applyPayload(body: SheetPayload) {
    setHeaders(body.headers);
    setColumns(body.columns?.length ? body.columns : columnsFor(body.headers));
    setRows(body.rows);
    setOptions(body.options);
    setFileName(body.fileName ?? "");
    setTab(body.tab);
  }

  async function load() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/sheet", { cache: "no-store" });
      const body = (await response.json()) as SheetPayload;
      if (!response.ok) {
        setRows([]);
        setHeaders([]);
        setError(body.error || "Could not load rows from Supabase.");
        return;
      }
      applyPayload(body);
    } catch {
      setRows([]);
      setError("Could not reach the editor server.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const filterKeys = FILTER_KEYS.filter((key) => headers.includes(key));
  const showDateFilters = headers.includes("modified_date");
  const dateOptions = useMemo(() => modifiedDateOptionsFromRows(rows), [rows]);
  const monthChoices = useMemo(() => {
    if (dateFilters.year) {
      return dateOptions.monthsByYear.get(dateFilters.year) ?? [];
    }
    return dateOptions.allMonths;
  }, [dateFilters.year, dateOptions]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter((row) => matches(row, headers, needle, filters, excluded, dateFilters));
  }, [rows, headers, query, filters, excluded, dateFilters]);

  function openEdit(row: SheetRow) {
    setDraft({ ...row.values });
    setEditor({ mode: "edit", row });
    setNotice("");
  }

  function openAdd() {
    setDraft(emptyValues(headers));
    setEditor({ mode: "add" });
    setNotice("");
  }

  async function save(values: Record<string, string>, row?: SheetRow) {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/sheet", {
        method: row ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          row
            ? { rowNumber: row.rowNumber, fileId: row.values.file_id ?? "", values }
            : { values },
        ),
      });
      const body = (await response.json()) as { row?: SheetRow; error?: string };
      if (!response.ok || !body.row) {
        setError(body.error || "Save failed.");
        return false;
      }
      setRows((current) => {
        if (!row) return [...current, body.row!];
        return current.map((item) => (item.rowNumber === row.rowNumber ? body.row! : item));
      });
      setNotice(row ? `Saved row ${body.row.rowNumber} to the index.` : `Added row ${body.row.rowNumber} to the index.`);
      setEditor(null);
      void load();
      return true;
    } catch {
      setError("Save failed.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function quickSave(row: SheetRow, key: string, value: string) {
    await save({ ...row.values, [key]: value }, row);
  }

  const shown = filtered.slice(0, visible);

  return (
    <main className="app">
      <header className="top">
        <div>
          <h1>Index editor</h1>
          <p className="sub">
            {tab}. Rows load from Supabase. Saves update the index.{" "}
            <a href="/collections/1">Collection 1</a>
          </p>
        </div>
      </header>

      {error ? <div className="banner">{error}</div> : null}
      {notice ? <div className="ok">{notice}</div> : null}
      {fileName ? <p className="muted">Source: {fileName}</p> : null}

      {rows.length === 0 ? null : (
        <>
          <input
            className="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setVisible(PAGE);
            }}
            placeholder="Search rows"
            aria-label="Search rows"
          />

          <div className="filters">
            {filterKeys.map((key) =>
              key === "category" || key === "topic" ? (
                <div className="field choice-filter" key={key}>
                  {key}
                  <ChoiceButtons
                    label={key}
                    value={filters[key] ?? ""}
                    choices={key === "topic" ? topicChoices(options.topic) : categoryChoices(options.category)}
                    emptyLabel="All"
                    onPick={(value) => {
                      setFilters((current) => ({ ...current, [key]: value }));
                      setVisible(PAGE);
                    }}
                  />
                  <p className="exclude-label">exclude {key}</p>
                  <ExcludeButtons
                    label={key}
                    choices={key === "topic" ? topicChoices(options.topic) : categoryChoices(options.category)}
                    excluded={excluded[key] ?? []}
                    onToggle={(value) => {
                      setExcluded((current) => {
                        const hidden = current[key] ?? [];
                        const next = hidden.includes(value) ? hidden.filter((item) => item !== value) : [...hidden, value];
                        return { ...current, [key]: next };
                      });
                      setVisible(PAGE);
                    }}
                  />
                </div>
              ) : (
                <label key={key}>
                  {key}
                  <select
                    value={filters[key] ?? ""}
                    onChange={(event) => {
                      setFilters((current) => ({ ...current, [key]: event.target.value }));
                      setVisible(PAGE);
                    }}
                  >
                    <option value="">All</option>
                    {(options[key] ?? []).map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                </label>
              ),
            )}
            {showDateFilters ? (
              <div className="field date-filter">
                modified_date
                <label>
                  year
                  <select
                    value={dateFilters.year}
                    onChange={(event) => {
                      const year = event.target.value;
                      setDateFilters((current) => {
                        let month = current.month;
                        if (year && month) {
                          const allowed = dateOptions.monthsByYear.get(year) ?? [];
                          if (!allowed.includes(month)) month = "";
                        }
                        return { year, month };
                      });
                      setVisible(PAGE);
                    }}
                  >
                    <option value="">All</option>
                    {dateOptions.years.map((year) => (
                      <option key={year} value={year}>
                        {year}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  month
                  <select
                    value={dateFilters.month}
                    onChange={(event) => {
                      setDateFilters((current) => ({ ...current, month: event.target.value }));
                      setVisible(PAGE);
                    }}
                  >
                    <option value="">All</option>
                    {monthChoices.map((month) => (
                      <option key={month} value={month}>
                        {monthLabel(month)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            ) : null}
          </div>
        </>
      )}

      <p className="count">
        {loading ? "Loading rows…" : `${filtered.length} of ${rows.length} rows`}
      </p>

      <div className="list">
        {shown.map((row) => {
          const modifiedWhen = modifiedDateSummary(row.values.modified_date ?? "");
          return (
          <article className="card" key={row.rowNumber}>
            <button className="card" style={{ border: 0, padding: 0, boxShadow: "none" }} onClick={() => openEdit(row)}>
              {isImageRow(row.values) ? <ImagePreview values={row.values} rowNumber={row.rowNumber} size="thumb" /> : null}
              <h2>{row.values.name || "(no name)"}</h2>
              <div className="card-description-block">
                <span className="description-label">Description</span>
                <p>{row.values.summary?.trim() || "—"}</p>
              </div>
              <div className="meta">
                <span className="chip">row {row.rowNumber}</span>
                {row.values.topic ? <span className="chip">{row.values.topic}</span> : null}
                {row.values.quality ? <span className="chip">{row.values.quality}</span> : null}
                {row.values.wool ? <span className="chip">wool {row.values.wool}</span> : null}
                {row.values.usage_status ? <span className="chip">{row.values.usage_status}</span> : null}
                {modifiedWhen ? (
                  <span className="chip" title={row.values.modified_date}>
                    {modifiedWhen}
                  </span>
                ) : null}
              </div>
            </button>
            <FilePreviewButton
              stored={row.stored}
              url={row.values.url}
              fileId={row.values.file_id}
              onPreview={() => setPreview(row)}
            />
            <div className="quick">
              {columns.filter((column) => column.quick).map((column) =>
                column.key === "category" || column.key === "topic" ? (
                  <div className="field choice-field" key={column.key}>
                    {column.key}
                    <ChoiceButtons
                      label={column.key}
                      value={row.values[column.key] ?? ""}
                      choices={
                        column.key === "topic"
                          ? topicChoices(options.topic, row.values.topic ?? "")
                          : categoryChoices(options.category, row.values.category ?? "")
                      }
                      disabled={saving}
                      onPick={(value) => {
                        if (value !== (row.values[column.key] ?? "")) void quickSave(row, column.key, value);
                      }}
                    />
                  </div>
                ) : (
                  <label className="field" key={column.key}>
                    {column.key}
                    <select
                      value={row.values[column.key] ?? ""}
                      disabled={saving}
                      onChange={(event) => void quickSave(row, column.key, event.target.value)}
                    >
                      <option value="">—</option>
                      {(options[column.key] ?? []).map((value) => (
                        <option key={value} value={value}>
                          {value}
                        </option>
                      ))}
                      {row.values[column.key] && !(options[column.key] ?? []).includes(row.values[column.key]) ? (
                        <option value={row.values[column.key]}>{row.values[column.key]}</option>
                      ) : null}
                    </select>
                  </label>
                ),
              )}
            </div>
          </article>
          );
        })}
      </div>

      {visible < filtered.length ? (
        <button className="more" onClick={() => setVisible((count) => count + PAGE)}>
          Show more
        </button>
      ) : null}

      {headers.length > 0 ? (
        <button className="fab" onClick={openAdd}>
          Add row
        </button>
      ) : null}

      {editor ? (
        <div className="drawer" role="dialog" aria-modal="true">
          <div className="panel">
            <div className="panel-head">
              <h2>{editor.mode === "add" ? "Add row" : `Edit row ${editor.row?.rowNumber}`}</h2>
              <button className="ghost" onClick={() => setEditor(null)}>
                Close
              </button>
            </div>
            {isImageRow(draft) ? <ImagePreview values={draft} rowNumber={editor.row?.rowNumber} size="large" /> : null}
            <div className="fields">
              {columns.map((column) =>
                column.key === "category" || column.key === "topic" ? (
                  <div className="field" key={column.key}>
                    {column.key}
                    <ChoiceButtons
                      label={column.key}
                      value={draft[column.key] ?? ""}
                      choices={
                        column.key === "topic"
                          ? topicChoices(options.topic, draft.topic ?? "")
                          : categoryChoices(options.category, draft.category ?? "")
                      }
                      disabled={saving}
                      onPick={(value) => setDraft((current) => ({ ...current, [column.key]: value }))}
                    />
                  </div>
                ) : (
                  <label className="field" key={column.key}>
                    {column.key}
                    {column.kind === "multiline" ? (
                      <textarea
                        rows={4}
                        value={draft[column.key] ?? ""}
                        onChange={(event) => setDraft((current) => ({ ...current, [column.key]: event.target.value }))}
                      />
                    ) : column.kind === "choice" ? (
                      <>
                        <input
                          list={`opt-${column.key}`}
                          value={draft[column.key] ?? ""}
                          onChange={(event) => setDraft((current) => ({ ...current, [column.key]: event.target.value }))}
                        />
                        <datalist id={`opt-${column.key}`}>
                          {(options[column.key] ?? []).map((value) => (
                            <option key={value} value={value} />
                          ))}
                        </datalist>
                      </>
                    ) : (
                      <input
                        type={column.kind === "number" ? "number" : column.kind === "date" ? "date" : column.kind === "url" ? "url" : "text"}
                        value={draft[column.key] ?? ""}
                        onChange={(event) => setDraft((current) => ({ ...current, [column.key]: event.target.value }))}
                      />
                    )}
                  </label>
                ),
              )}
            </div>
            {editor.row ? (
              <FilePreviewButton
                stored={editor.row.stored}
                url={editor.row.values.url}
                fileId={editor.row.values.file_id}
                onPreview={() => setPreview(editor.row!)}
              />
            ) : null}
            <div className="actions">
              <button className="ghost" onClick={() => setEditor(null)}>
                Cancel
              </button>
              <button className="primary" disabled={saving} onClick={() => void save(draft, editor.row)}>
                {saving ? "Saving…" : "Save to index"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {preview?.values.file_id ? (
        <FilePreviewPanel
          fileId={preview.values.file_id}
          name={preview.values.name ?? ""}
          mime={preview.fileMime || preview.values.mime_type || ""}
          onClose={() => setPreview(null)}
        />
      ) : null}
    </main>
  );
}
