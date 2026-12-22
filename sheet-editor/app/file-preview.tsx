"use client";

import { useEffect, useState } from "react";

const TEXT_LIMIT = 200_000;

type PreviewKind = "image" | "pdf" | "video" | "audio" | "text" | "other";

export function fileSrc(fileId: string): string {
  return `/api/file?file_id=${encodeURIComponent(fileId)}`;
}

export function imagePreviewSrc(fileId: string, mime: string, name: string): string {
  const type = mime.toLowerCase();
  if (type === "image/heic" || type === "image/heif" || /\.(heic|heif)$/i.test(name)) {
    return `/api/preview?file_id=${encodeURIComponent(fileId)}`;
  }
  return fileSrc(fileId);
}

/** Original Drive or Docs URL from the stored row URL. Empty when the row has no such location. */
export function driveLocation(url?: string): string {
  const value = (url ?? "").trim();
  if (!/^https?:\/\//i.test(value)) return "";
  try {
    const host = new URL(value).hostname.toLowerCase();
    if (host === "drive.google.com" || host === "docs.google.com") return value;
    return "";
  } catch {
    return "";
  }
}

export function previewKind(mime: string, name: string): PreviewKind {
  const type = mime.toLowerCase();
  const lower = name.toLowerCase();
  if (type.startsWith("image/") || /\.(png|jpe?g|gif|webp|bmp|svg|heic|heif)$/i.test(lower)) return "image";
  if (type === "application/pdf" || lower.endsWith(".pdf")) return "pdf";
  if (type.startsWith("video/") || type === "application/mp4" || /\.(mp4|webm|mov)$/i.test(lower)) return "video";
  if (type.startsWith("audio/") || /\.(mp3|wav|ogg|m4a)$/i.test(lower)) return "audio";
  if (
    type.startsWith("text/") ||
    type === "application/json" ||
    type === "application/javascript" ||
    /\.(txt|md|csv|json|css|js|py|html)$/i.test(lower)
  ) {
    return "text";
  }
  return "other";
}

function DriveLink({ href }: { href: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" onClick={(event) => event.stopPropagation()}>
      Google Drive
    </a>
  );
}

export function FilePreviewButton({
  stored,
  url,
  fileId,
  image,
  onPreview,
}: {
  stored?: boolean;
  url?: string;
  fileId?: string;
  image?: boolean;
  onPreview: () => void;
}) {
  const drive = driveLocation(url);
  const preview = Boolean(stored && fileId);
  const showDrive = !image && Boolean(drive);
  const openFile = !preview && !showDrive && /^https?:\/\//i.test(url ?? "");

  if (!preview && !openFile && !showDrive) return null;

  return (
    <p className="file-link">
      {preview ? (
        <button
          type="button"
          className="linkish"
          onClick={(event) => {
            event.stopPropagation();
            onPreview();
          }}
        >
          Preview
        </button>
      ) : null}
      {openFile ? (
        <a href={url} target="_blank" rel="noreferrer" onClick={(event) => event.stopPropagation()}>
          Open file
        </a>
      ) : null}
      {showDrive ? <DriveLink href={drive} /> : null}
    </p>
  );
}

export function FilePreviewPanel({
  fileId,
  name,
  mime,
  onClose,
}: {
  fileId: string;
  name: string;
  mime: string;
  onClose: () => void;
}) {
  const kind = previewKind(mime, name);
  const src = fileSrc(fileId);
  const imageSrc = imagePreviewSrc(fileId, mime, name);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(kind === "text");

  useEffect(() => {
    if (kind !== "text") return;
    let cancelled = false;
    setLoading(true);
    setError("");
    void fetch(src, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load the stored file.");
        const body = await response.text();
        if (!cancelled) setText(body.length > TEXT_LIMIT ? `${body.slice(0, TEXT_LIMIT)}\n…` : body);
      })
      .catch(() => {
        if (!cancelled) setError("Could not load the stored file.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [kind, src]);

  return (
    <div className="drawer preview-drawer" role="dialog" aria-modal="true" aria-label={`Preview ${name || "file"}`}>
      <div className="panel">
        <div className="panel-head">
          <h2>{name || "File preview"}</h2>
          <button className="ghost" onClick={onClose}>
            Close
          </button>
        </div>
        <p className="muted">Stored in Supabase.</p>
        {kind === "image" ? (
          <div className="preview large file-stage">
            <img src={imageSrc} alt="" />
          </div>
        ) : null}
        {kind === "pdf" ? <iframe className="file-frame" title={name || "PDF preview"} src={src} /> : null}
        {kind === "video" ? <video className="file-media" src={src} controls /> : null}
        {kind === "audio" ? <audio className="file-media" src={src} controls /> : null}
        {kind === "text" ? (
          loading ? <p className="muted">Loading preview…</p> : error ? <div className="banner">{error}</div> : <pre className="file-text">{text}</pre>
        ) : null}
        {kind === "other" ? (
          <p className="muted">This file type cannot be shown in the browser. The stored file can still be opened.</p>
        ) : null}
        <p className="file-link">
          <a href={src} target="_blank" rel="noreferrer">
            Open stored file
          </a>
        </p>
      </div>
    </div>
  );
}
