"use client";

import { useEffect, useMemo, useState } from "react";
import {
  FILTER_KEYS,
  columnsFor,
  emptyValues,
  type Column,
  type SheetRow,
} from "../lib/columns";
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

function matches(row: SheetRow, headers: string[], query: string, filters: Record<string, string>): boolean {
  if (query) {
    const hay = headers.map((key) => row.values[key] ?? "").join(" ").toLowerCase();
    if (!hay.includes(query)) return false;
  }
  for (const [key, wanted] of Object.entries(filters)) {
    if (wanted && row.values[key] !== wanted) return false;
  }
  return true;
}

export default function HomePage() {
  const [headers, setHeaders] = useState<string[]>([]);
  const [columns, setColumns] = useState<Column[]>([]);
  const [rows, setRows] = useState<SheetRow[]>([]);
  const [options, setOptions] = useState<Record<string, string[]>>({});
  const [fileName, setFileName] = useState("");
  const [tab, setTab] = useState("00_Index_All_Flat");
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [visible, setVisible] = useState(PAGE);
  const [loading, setLoading] = useState(true);
  const [needsFile, setNeedsFile] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editor, setEditor] = useState<{ mode: "edit" | "add"; row?: SheetRow } | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  function applyPayload(body: SheetPayload) {
    setHeaders(body.headers);
    setColumns(body.columns?.length ? body.columns : columnsFor(body.headers));
    setRows(body.rows);
    setOptions(body.options);
    setFileName(body.fileName ?? "");
    setTab(body.tab);
    setNeedsFile(false);
  }

  async function load() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/sheet", { cache: "no-store" });
      const body = (await response.json()) as SheetPayload;
      if (response.status === 409) {
        setRows([]);
        setNeedsFile(true);
        setError(body.error || "Open the Excel workbook to load its rows.");
        return;
      }
      if (!response.ok) {
        setRows([]);
        setError(body.error || "Could not load the workbook.");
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

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter((row) => matches(row, headers, needle, filters));
  }, [rows, headers, query, filters]);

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

  async function openFile(file: File) {
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const form = new FormData();
      form.set("workbook", file);
      const response = await fetch("/api/sheet", { method: "POST", body: form });
      const body = (await response.json()) as SheetPayload;
      if (!response.ok) {
        setError(body.error || "Could not open that workbook.");
        return;
      }
      applyPayload(body);
      setNotice(`Loaded ${body.rows.length} rows from the workbook.`);
    } catch {
      setError("Could not open that workbook.");
    } finally {
      setLoading(false);
    }
  }

  async function download() {
    setError("");
    try {
      const response = await fetch("/api/sheet?download=1", { cache: "no-store" });
      if (!response.ok) {
        const body = (await response.json()) as { error?: string };
        setError(body.error || "Download failed.");
        return;
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName || "00_Index_All_Flat.xlsx";
      link.click();
      URL.revokeObjectURL(url);
      setNotice("Downloaded the updated workbook.");
    } catch {
      setError("Download failed.");
    }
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
      setNotice(row ? `Saved row ${body.row.rowNumber} to the workbook.` : `Added row ${body.row.rowNumber} to the workbook.`);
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
            Workbook tab {tab}. Saves update the working file. Download it when you are done.
          </p>
        </div>
        {rows.length > 0 ? (
          <button className="ghost" onClick={() => void download()}>
            Download
          </button>
        ) : null}
      </header>

      <label className="filepick">
        Open workbook
        <input
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void openFile(file);
            event.target.value = "";
          }}
        />
      </label>

      {error ? <div className="banner">{error}</div> : null}
      {notice ? <div className="ok">{notice}</div> : null}
      {fileName ? <p className="muted">Working file: {fileName}</p> : null}

      {needsFile || rows.length === 0 ? null : (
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
            {filterKeys.map((key) => (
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
            ))}
          </div>
        </>
      )}

      <p className="count">
        {loading ? "Loading rows…" : `${filtered.length} of ${rows.length} rows`}
      </p>

      <div className="list">
        {shown.map((row) => (
          <article className="card" key={row.rowNumber}>
            <button className="card" style={{ border: 0, padding: 0, boxShadow: "none" }} onClick={() => openEdit(row)}>
              {isImageRow(row.values) ? <ImagePreview values={row.values} rowNumber={row.rowNumber} size="thumb" /> : null}
              <h2>{row.values.name || "(no name)"}</h2>
              <div className="meta">
                <span className="chip">row {row.rowNumber}</span>
                {row.values.status ? <span className="chip">{row.values.status}</span> : null}
                {row.values.topic ? <span className="chip">{row.values.topic}</span> : null}
                {row.values.quality ? <span className="chip">{row.values.quality}</span> : null}
                {row.values.wool ? <span className="chip">wool {row.values.wool}</span> : null}
                {row.values.usage_status ? <span className="chip">{row.values.usage_status}</span> : null}
                {row.values.modified_date ? <span className="chip">{row.values.modified_date}</span> : null}
              </div>
            </button>
            <div className="quick">
              {columns.filter((column) => column.quick).map((column) => (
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
              ))}
            </div>
          </article>
        ))}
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
              {columns.map((column) => (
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
              ))}
            </div>
            {editor.row?.values.url && /^https?:\/\//i.test(editor.row.values.url) ? (
              <p className="muted">
                <a href={editor.row.values.url} target="_blank" rel="noreferrer">
                  Open file
                </a>
              </p>
            ) : null}
            <div className="actions">
              <button className="ghost" onClick={() => setEditor(null)}>
                Cancel
              </button>
              <button className="primary" disabled={saving} onClick={() => void save(draft, editor.row)}>
                {saving ? "Saving…" : "Save to workbook"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
