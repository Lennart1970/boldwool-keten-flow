import convert from "heic-convert";

const HEIC_BRANDS = new Set(["heic", "heif", "mif1", "msf1", "heix", "hevc", "hevx"]);

export function isHeicFile(mimeType: string, name: string, bytes?: Buffer): boolean {
  const mime = mimeType.toLowerCase();
  if (mime === "image/heic" || mime === "image/heif") return true;
  if (bytes && looksLikeHeic(bytes)) return true;
  if ((mime === "" || mime === "application/octet-stream" || mime === "image/jpeg") && /\.(heic|heif)$/i.test(name)) {
    return Boolean(bytes && looksLikeHeic(bytes));
  }
  return /\.(heic|heif)$/i.test(name) && mime !== "image/jpeg" && mime !== "image/png" && mime !== "image/webp";
}

function looksLikeHeic(bytes: Buffer): boolean {
  if (bytes.length < 12) return false;
  if (bytes.toString("ascii", 4, 8) !== "ftyp") return false;
  return HEIC_BRANDS.has(bytes.toString("ascii", 8, 12).toLowerCase());
}

export async function heicToJpeg(bytes: Buffer): Promise<Buffer> {
  const output = await convert({
    buffer: bytes,
    format: "JPEG",
    quality: 0.82,
  });
  return Buffer.from(output);
}
