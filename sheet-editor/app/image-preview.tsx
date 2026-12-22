"use client";

import { useState } from "react";

const IMAGE_NAME = /\.(png|jpe?g|gif|webp|heif|heic|bmp|svg)$/i;
const FILE_ID = /^[A-Za-z0-9_-]{10,128}$/;

export function isImageRow(values: Record<string, string>): boolean {
  const mime = values.mime_type ?? "";
  const name = values.name ?? "";
  const category = values.category ?? "";
  return mime.startsWith("image/") || category === "image" || IMAGE_NAME.test(name);
}

export function previewSrc(values: Record<string, string>, rowNumber?: number, size: "thumb" | "large" = "large"): string {
  const thumb = size === "thumb" ? "&size=thumb" : "";
  if (rowNumber && rowNumber >= 1) return `/api/preview?row=${rowNumber}${thumb}`;
  const fileId = (values.file_id ?? "").trim();
  if (FILE_ID.test(fileId) && size === "thumb") return `/api/preview?file_id=${encodeURIComponent(fileId)}&size=thumb`;
  if (FILE_ID.test(fileId) || /^https:\/\//i.test((values.url ?? "").trim())) return "";
  return "";
}

export function ImagePreview({
  values,
  rowNumber,
  size,
}: {
  values: Record<string, string>;
  rowNumber?: number;
  size: "thumb" | "large";
}) {
  const src = previewSrc(values, rowNumber, size);
  const [failedSrc, setFailedSrc] = useState("");
  const failed = failedSrc === src && src !== "";
  const missing = !src;

  if (!isImageRow(values)) return null;

  if (missing || failed) {
    return (
      <div className={`preview fallback ${size}`} role="status">
        {missing
          ? "No image link on this row."
          : "Preview unavailable. The image may be private or the link did not load."}
      </div>
    );
  }

  return (
    <div className={`preview ${size}`}>
      <img
        src={src}
        alt=""
        referrerPolicy="no-referrer"
        onError={() => setFailedSrc(src)}
        onLoad={(event) => {
          if (event.currentTarget.naturalWidth === 0) setFailedSrc(src);
        }}
      />
    </div>
  );
}
