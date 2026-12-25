#!/usr/bin/env node
/**
 * Incremental Google Docs → Markdown sync.
 * Lists Docs the configured Google identity can read, exports Markdown,
 * uploads docs/<file_id>.md to the private bucket boldwool-docs, and upserts public.documents.
 *
 * Credentials come only from the environment:
 *   SUPABASE_URL, SUPABASE_SECRET_KEY
 *   and one of:
 *   GOOGLE_SERVICE_ACCOUNT_JSON
 *   GOOGLE_OAUTH_CLIENT_ID + GOOGLE_OAUTH_CLIENT_SECRET + GOOGLE_OAUTH_REFRESH_TOKEN
 *
 * Usage:
 *   node scripts/sync-docs.mjs
 *   node scripts/sync-docs.mjs --from-dir /path/to/exports
 *
 * --from-dir expects catalog.json plus <file_id>.md files. It uses the same
 * skip/update/delete rules and does not call Google.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const BUCKET = "boldwool-docs";
const DOC_MIME = "application/vnd.google-apps.document";

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required.`);
  return value;
}

function supabase() {
  const url = required("SUPABASE_URL");
  const key = required("SUPABASE_SECRET_KEY");
  if (!key.startsWith("sb_secret_")) throw new Error("SUPABASE_SECRET_KEY must be a Supabase secret key.");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, init) => {
        const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
        headers.set("apikey", key);
        if (headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
        return fetch(input, { ...init, headers });
      },
    },
  });
}

function b64url(input) {
  return Buffer.from(input).toString("base64url");
}

async function googleAccessToken() {
  const serviceAccount = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim();
  if (serviceAccount) {
    const creds = JSON.parse(serviceAccount);
    const now = Math.floor(Date.now() / 1000);
    const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const claim = b64url(JSON.stringify({
      iss: creds.client_email,
      scope: "https://www.googleapis.com/auth/drive.readonly",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }));
    const signer = crypto.createSign("RSA-SHA256");
    signer.update(`${header}.${claim}`);
    const jwt = `${header}.${claim}.${signer.sign(creds.private_key, "base64url")}`;
    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: jwt,
      }),
    });
    const body = await response.json();
    if (!response.ok || !body.access_token) throw new Error("Google service-account token request failed.");
    return body.access_token;
  }

  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim();
  const refresh = process.env.GOOGLE_OAUTH_REFRESH_TOKEN?.trim();
  if (clientId && clientSecret && refresh) {
    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refresh,
        grant_type: "refresh_token",
      }),
    });
    const body = await response.json();
    if (!response.ok || !body.access_token) throw new Error("Google refresh-token request failed.");
    return body.access_token;
  }

  throw new Error("Set GOOGLE_SERVICE_ACCOUNT_JSON or the Google OAuth refresh-token variables.");
}

async function driveJson(token, url) {
  const response = await fetch(url, { headers: { authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error(`Drive request failed (${response.status}).`);
  return response.json();
}

async function listDriveDocs(token) {
  const docs = [];
  let pageToken = "";
  do {
    const params = new URLSearchParams({
      q: `mimeType = '${DOC_MIME}' and trashed = false`,
      pageSize: "100",
      fields: "nextPageToken,files(id,name,modifiedTime,parents,webViewLink)",
      corpora: "allDrives",
      includeItemsFromAllDrives: "true",
      supportsAllDrives: "true",
    });
    if (pageToken) params.set("pageToken", pageToken);
    const body = await driveJson(token, `https://www.googleapis.com/drive/v3/files?${params}`);
    for (const file of body.files ?? []) {
      docs.push({
        file_id: file.id,
        name: file.name ?? "",
        modified_time: file.modifiedTime ?? "",
        parent_id: file.parents?.[0] ?? "",
        url: `https://drive.google.com/file/d/${file.id}/view`,
      });
    }
    pageToken = body.nextPageToken ?? "";
  } while (pageToken);
  return docs;
}

async function folderName(token, folderId, cache) {
  if (!folderId) return "";
  if (cache.has(folderId)) return cache.get(folderId);
  try {
    const body = await driveJson(
      token,
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folderId)}?fields=name&supportsAllDrives=true`,
    );
    cache.set(folderId, body.name ?? "");
  } catch {
    cache.set(folderId, "");
  }
  return cache.get(folderId);
}

async function exportMarkdown(token, fileId) {
  const headers = { authorization: `Bearer ${token}` };
  const markdownUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=${encodeURIComponent("text/markdown")}`;
  const markdown = await fetch(markdownUrl, { headers });
  if (markdown.ok) return await markdown.text();
  const plainUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=${encodeURIComponent("text/plain")}`;
  const plain = await fetch(plainUrl, { headers });
  if (!plain.ok) throw new Error(`Could not export ${fileId}.`);
  return await plain.text();
}

function summaryFrom(markdown) {
  const paragraphs = markdown
    .split(/\n\s*\n/)
    .map((part) => part.replace(/^#+\s*/, "").replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const first = paragraphs[0] ?? "";
  return first.length > 300 ? `${first.slice(0, 297)}...` : first;
}

function wordCount(markdown) {
  const words = markdown.trim().split(/\s+/).filter(Boolean);
  return words.length;
}

function sameInstant(left, right) {
  if (!left || !right) return false;
  return new Date(left).getTime() === new Date(right).getTime();
}

async function loadItemMeta(client) {
  const meta = new Map();
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await client
      .from("items")
      .select("file_id, topic, tags, usage_status, original_folder, original_path, summary")
      .range(from, from + pageSize - 1);
    if (error) throw new Error("Could not read items metadata.");
    for (const row of data ?? []) meta.set(row.file_id, row);
    if (!data || data.length < pageSize) break;
  }
  return meta;
}

async function loadExisting(client) {
  const existing = new Map();
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await client
      .from("documents")
      .select("file_id, drive_modified_at, deleted, storage_path")
      .range(from, from + pageSize - 1);
    if (error) throw new Error("Could not read documents.");
    for (const row of data ?? []) existing.set(row.file_id, row);
    if (!data || data.length < pageSize) break;
  }
  return existing;
}

async function storedMarkdownNames(client) {
  const names = new Set();
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await client.storage.from(BUCKET).list("docs", {
      limit: pageSize,
      offset,
    });
    if (error) throw new Error("Could not list stored Markdown files.");
    for (const object of data ?? []) names.add(object.name);
    if (!data || data.length < pageSize) break;
  }
  return names;
}

async function uploadMarkdown(client, fileId, markdown) {
  const storagePath = `docs/${fileId}.md`;
  const { error } = await client.storage.from(BUCKET).upload(storagePath, markdown, {
    contentType: "text/markdown; charset=utf-8",
    upsert: true,
  });
  if (error) throw new Error(`Could not upload ${storagePath}.`);
  return storagePath;
}

async function syncCatalog(client, catalog, readMarkdown, folderLookup) {
  const existing = await loadExisting(client);
  const stored = await storedMarkdownNames(client);
  const items = await loadItemMeta(client);
  const seen = new Set();
  const counts = { created: 0, updated: 0, skipped: 0, deleted: 0, failed: 0 };

  for (const doc of catalog) {
    seen.add(doc.file_id);
    const previous = existing.get(doc.file_id);
    const objectName = `${doc.file_id}.md`;
    if (
      previous &&
      !previous.deleted &&
      stored.has(objectName) &&
      sameInstant(previous.drive_modified_at, doc.modified_time)
    ) {
      counts.skipped += 1;
      continue;
    }
    try {
      const markdown = await readMarkdown(doc);
      const storagePath = await uploadMarkdown(client, doc.file_id, markdown);
      const item = items.get(doc.file_id);
      const folder = doc.original_folder || (folderLookup ? await folderLookup(doc) : "") || item?.original_folder || "";
      const row = {
        file_id: doc.file_id,
        name: doc.name || "",
        summary: summaryFrom(markdown) || item?.summary || "",
        topic: item?.topic || "",
        tags: item?.tags || "",
        usage_status: item?.usage_status || "",
        modified_date: doc.modified_time ? doc.modified_time.slice(0, 10) : null,
        drive_modified_at: doc.modified_time || null,
        url: doc.url || `https://drive.google.com/file/d/${doc.file_id}/view`,
        original_folder: folder,
        original_path: item?.original_path || folder,
        storage_path: storagePath,
        content: markdown,
        word_count: wordCount(markdown),
        deleted: false,
        updated_at: new Date().toISOString(),
      };
      const { error } = await client.from("documents").upsert(row, { onConflict: "file_id" });
      if (error) throw new Error(error.message);
      if (previous) counts.updated += 1;
      else counts.created += 1;
    } catch (error) {
      counts.failed += 1;
      console.error(`sync failed ${doc.file_id}: ${error instanceof Error ? error.message : "error"}`);
    }
  }

  for (const [fileId, row] of existing) {
    if (seen.has(fileId) || row.deleted) continue;
    const { error } = await client
      .from("documents")
      .update({ deleted: true, updated_at: new Date().toISOString() })
      .eq("file_id", fileId);
    if (error) throw new Error("Could not mark a missing document deleted.");
    counts.deleted += 1;
  }

  console.log(JSON.stringify(counts));
  return counts;
}

async function fromDir(dir) {
  const catalog = JSON.parse(fs.readFileSync(path.join(dir, "catalog.json"), "utf8"));
  const client = supabase();
  return syncCatalog(
    client,
    catalog,
    async (doc) => fs.readFileSync(path.join(dir, `${doc.file_id}.md`), "utf8"),
    null,
  );
}

async function fromDrive() {
  const token = await googleAccessToken();
  const catalog = await listDriveDocs(token);
  const folders = new Map();
  const client = supabase();
  return syncCatalog(
    client,
    catalog,
    async (doc) => exportMarkdown(token, doc.file_id),
    async (doc) => folderName(token, doc.parent_id, folders),
  );
}

const dirFlag = process.argv.indexOf("--from-dir");
const run = dirFlag >= 0 ? fromDir(process.argv[dirFlag + 1]) : fromDrive();
run.catch((error) => {
  console.error(error instanceof Error ? error.message : "Sync failed.");
  process.exit(1);
});
