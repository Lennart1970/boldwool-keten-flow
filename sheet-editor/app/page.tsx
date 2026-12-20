"use client";

import { useEffect, useMemo, useState } from "react";
import {
  COLUMNS,
  FILTER_KEYS,
  HEADERS,
  emptyValues,
  type Header,
  type SheetRow,
} from "../lib/columns";

type SheetPayload = {
  tab: string;
  sheetUrl: string;
  headers: string[];
  rows: SheetRow[];
  options: Record<string, string[]>;
  error?: string;
};

const PAGE = 30;

function matches(row: SheetRow, query: string, filters: Partial<Record<Header, string>>): boolean {
  if (query) {
    const hay = HEADERS.map((key) => row.values[key]).join(" ").toLowerCase();
    if (!hay.includes(query)) return false;
  }
  for (const key of FILTER_KEYS) {
    const wanted = filters[key];
    if (wanted && row.values[key] !== wanted) return false;
  }
  return true;
}

export default function HomePage() {
  const [rows, setRows] = useState<SheetRow[]>([]);
  const [options, setOptions] = useState<Record<string, string[]>>({});
  const [sheetUrl, setSheetUrl] = useState("");
  const [tab, setTab] = useState("00_Index_All_Flat");
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<Partial<Record<Header, string>>>({});
  const [visible, setVisible] = useState(PAGE);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editor, setEditor] = useState<{ mode: "edit" | "add"; row?: SheetRow } | null>(null);
  const [draft, setDraft] = useState<Record<Header, string>>(emptyValues());
  const [saving, setSaving] = useState(false);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/sheet", { cache: "no-store" });
      const body = (await response.json()) as SheetPayload;
      if (!response.ok) {
        setRows([]);
        setError(body.error || "Could not load the sheet.");
        return;
      }
      setRows(body.rows);
      setOptions(body.options);
      setSheetUrl(body.sheetUrl);
      setTab(body.tab);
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

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter((row) => matches(row, needle, filters));
  }, [rows, query, filters]);

  function openEdit(row: SheetRow) {
    setDraft({ ...row.values });
    setEditor({ mode: "edit", row });
    setNotice("");
  }

  function openAdd() {
    setDraft(emptyValues());
    setEditor({ mode: "add" });
    setNotice("");
  }

  async function save(values: Record<Header, string>, row?: SheetRow) {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/sheet", {
        method: row ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          row
            ? { rowNumber: row.rowNumber, fileId: row.values.file_id, values }
            : { values },
        ),
      });
      const body = (await response.json()) as { row?: SheetRow; error?: string };
      if (!response.ok || !body.row) {
        setError(body.error || "Save failed.");
        return false;
      }
      setRows((current) => {
        const next = row
          ? current.map((item) => (item.rowNumber === body.row!.rowNumber ? body.row! : item))
          : [...current, body.row!];
        return next;
      });
      setNotice(row ? `Saved row ${body.row.rowNumber}.` : `Added row ${body.row.rowNumber}.`);
      setEditor(null);
      return true;
    } catch {
      setError("Save failed.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function quickSave(row: SheetRow, key: Header, value: string) {
    const values = { ...row.values, [key]: value };
    await save(values, row);
  }

  const shown = filtered.slice(0, visible);

  return (
    <main className="app">
      <header className="top">
        <div>
          <h1>Index editor</h1>
          <p className="sub">Live sheet tab {tab}. Saves go to the Google Sheet.</p>
        </div>
        {sheetUrl ? (
          <a className="sheet-link" href={sheetUrl} target="_blank" rel="noreferrer">
            Open sheet
          </a>
        ) : null}
      </header>

      {error ? <div className="banner">{error}</div> : null}
      {notice ? <div className="ok">{notice}</div> : null}

      <input
        className="search"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setVisible(PAGE);
        }}
        placeholder="Search name, tags, summary, folder…"
        aria-label="Search rows"
      />

      <div className="filters">
        {FILTER_KEYS.map((key) => (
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

      <p className="count">
        {loading ? "Loading rows…" : `${filtered.length} of ${rows.length} rows`}
      </p>

      <div className="list">
        {shown.map((row) => (
          <article className="card" key={row.rowNumber}>
            <button className="card" style={{ border: 0, padding: 0, boxShadow: "none" }} onClick={() => openEdit(row)}>
              <h2>{row.values.name || "(no name)"}</h2>
              <div className="meta">
                <span className="chip">row {row.rowNumber}</span>
                {row.values.topic ? <span className="chip">{row.values.topic}</span> : null}
                {row.values.quality ? <span className="chip">{row.values.quality}</span> : null}
                {row.values.wool ? <span className="chip">wool {row.values.wool}</span> : null}
                {row.values.usage_status ? <span className="chip">{row.values.usage_status}</span> : null}
                {row.values.modified_date ? <span className="chip">{row.values.modified_date}</span> : null}
              </div>
            </button>
            <div className="quick">
              {COLUMNS.filter((column) => column.quick).map((column) => (
                <label className="field" key={column.key}>
                  {column.key}
                  <select
                    value={row.values[column.key]}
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

      <button className="fab" onClick={openAdd}>
        Add row
      </button>

      {editor ? (
        <div className="drawer" role="dialog" aria-modal="true">
          <div className="panel">
            <div className="panel-head">
              <h2>{editor.mode === "add" ? "Add row" : `Edit row ${editor.row?.rowNumber}`}</h2>
              <button className="ghost" onClick={() => setEditor(null)}>
                Close
              </button>
            </div>
            <div className="fields">
              {COLUMNS.map((column) => (
                <label className="field" key={column.key}>
                  {column.key}
                  {column.kind === "multiline" ? (
                    <textarea
                      rows={4}
                      value={draft[column.key]}
                      onChange={(event) => setDraft((current) => ({ ...current, [column.key]: event.target.value }))}
                    />
                  ) : column.kind === "choice" ? (
                    <>
                      <input
                        list={`opt-${column.key}`}
                        value={draft[column.key]}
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
                      value={draft[column.key]}
                      onChange={(event) => setDraft((current) => ({ ...current, [column.key]: event.target.value }))}
                    />
                  )}
                </label>
              ))}
            </div>
            {editor.row?.values.url ? (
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
              <button
                className="primary"
                disabled={saving}
                onClick={() => void save(draft, editor.row)}
              >
                {saving ? "Saving…" : "Save to sheet"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
