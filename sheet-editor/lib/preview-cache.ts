import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const CACHE_DIR = "/tmp/sheet-editor-previews";

export function previewCachePath(rowNumber: number): string {
  return path.join(CACHE_DIR, `${rowNumber}.jpg`);
}

export async function readPreview(rowNumber: number): Promise<Buffer | null> {
  try {
    return await readFile(previewCachePath(rowNumber));
  } catch {
    return null;
  }
}

export async function writePreview(rowNumber: number, bytes: Buffer): Promise<void> {
  await mkdir(CACHE_DIR, { recursive: true });
  await writeFile(previewCachePath(rowNumber), bytes);
}
