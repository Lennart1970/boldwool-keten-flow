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

export function previewSrc(values: Record<string, string>): string {
  const fileId = (values.file_id ?? "").trim();
  if (FILE_ID.test(fileId)) {
    return `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w400`;
  }
  const url = (values.url ?? "").trim();
  if (/^https:\/\//i.test(url)) return url;
  return "";
}

export function ImagePreview({
  values,
  size,
}: {
  values: Record<string, string>;
  size: "thumb" | "large";
}) {
  const src = previewSrc(values);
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
