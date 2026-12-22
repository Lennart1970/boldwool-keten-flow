"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { modifiedDateSummary } from "../../../lib/columns";
import type { SheetRow } from "../../../lib/columns";
import { isImageRow } from "../../image-preview";
import { SessionBar } from "../../session-bar";

type CollectionPayload = {
  id: string;
  slug: string;
  title: string;
  description: string;
  sourceRows: number[];
  items: SheetRow[];
  error?: string;
};

function previewByFileId(fileId: string): string {
  const id = fileId.trim();
  return id ? `/api/preview?file_id=${encodeURIComponent(id)}&size=thumb` : "";
}

function CollectionImage({ row }: { row: SheetRow }) {
  const fileId = row.values.file_id ?? "";
  const src = previewByFileId(fileId);
  const [failed, setFailed] = useState(false);

  if (!isImageRow(row.values)) {
    return <div className="collection-fallback">No image on this row.</div>;
  }
  if (!src || failed) {
    return <div className="collection-fallback">Preview unavailable.</div>;
  }

  return (
    <div className="collection-media">
      <img
        src={src}
        alt=""
        loading="lazy"
        onError={() => setFailed(true)}
      />
    </div>
  );
}

export default function CollectionPage() {
  const params = useParams();
  const slug = String(params?.slug ?? "");
  const [body, setBody] = useState<CollectionPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!slug) return;
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const response = await fetch(`/api/collections/${encodeURIComponent(slug)}`, { cache: "no-store" });
        const data = (await response.json()) as CollectionPayload;
        if (!cancelled) {
          setBody(
            response.ok
              ? data
              : { ...data, items: [], sourceRows: [], id: "", slug, title: "", description: "" },
          );
        }
      } catch {
        if (!cancelled) {
          setBody({
            error: "Could not load collection.",
            items: [],
            sourceRows: [],
            id: "",
            slug,
            title: "",
            description: "",
          });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [slug]);

  const title = body?.title || (loading ? "Loading…" : "Collection");

  return (
    <main className="app collection-page">
      <header className="top">
        <div>
          <p className="muted" style={{ marginBottom: 4 }}>
            <Link href="/">Index editor</Link>
          </p>
          <h1>{title}</h1>
          {body?.description ? <p className="sub">{body.description}</p> : null}
          {body?.sourceRows?.length ? (
            <p className="muted">
              Rows {body.sourceRows.join(", ")} · {body.items.length} items
            </p>
          ) : null}
        </div>
        <SessionBar />
      </header>

      {body?.error ? <div className="banner">{body.error}</div> : null}

      <div className="collection-grid">
        {body?.items.map((row) => {
          const when = modifiedDateSummary(row.values.modified_date ?? "");
          return (
            <article className="collection-card" key={row.values.file_id}>
              <CollectionImage row={row} />
              <h2>{row.values.name || "(no name)"}</h2>
              <div className="collection-description">
                <span className="description-label">Description</span>
                <p>{row.values.summary?.trim() || "—"}</p>
              </div>
              <div className="meta">
                {row.values.topic ? <span className="chip">{row.values.topic}</span> : null}
                {when ? (
                  <span className="chip" title={row.values.modified_date}>
                    {when}
                  </span>
                ) : null}
              </div>
            </article>
          );
        })}
      </div>

      {!loading && body && body.items.length === 0 && !body.error ? (
        <p className="muted">This collection has no items yet.</p>
      ) : null}
    </main>
  );
}