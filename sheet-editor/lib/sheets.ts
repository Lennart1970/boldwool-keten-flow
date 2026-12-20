import { createSign } from "node:crypto";
import {
  HEADERS,
  SHEET_TITLE,
  SPREADSHEET_ID,
  cellsFromValues,
  emptyValues,
  rowFromCells,
  type Header,
  type SheetRow,
} from "./columns";

type ServiceAccount = {
  client_email: string;
  private_key: string;
  token_uri?: string;
};

type TokenCache = { token: string; expiresAt: number };

let tokenCache: TokenCache | null = null;

export class SheetConfigError extends Error {
  status = 503;
}

export class SheetRequestError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

function readServiceAccount(): ServiceAccount {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) {
    throw new SheetConfigError(
      "GOOGLE_SERVICE_ACCOUNT_JSON is not set. The editor cannot read or write the live sheet until that secret is added.",
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new SheetConfigError("GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON.");
  }
  if (!parsed || typeof parsed !== "object") {
    throw new SheetConfigError("GOOGLE_SERVICE_ACCOUNT_JSON is missing service account fields.");
  }
  const record = parsed as Record<string, unknown>;
  const client_email = typeof record.client_email === "string" ? record.client_email : "";
  const private_key = typeof record.private_key === "string" ? record.private_key.replace(/\\n/g, "\n") : "";
  const token_uri = typeof record.token_uri === "string" ? record.token_uri : undefined;
  if (!client_email || !private_key) {
    throw new SheetConfigError("GOOGLE_SERVICE_ACCOUNT_JSON is missing client_email or private_key.");
  }
  return { client_email, private_key, token_uri };
}

function b64url(value: string | Buffer): string {
  return Buffer.from(value).toString("base64url");
}

async function accessToken(): Promise<string> {
  if (tokenCache && tokenCache.expiresAt > Date.now() + 60_000) {
    return tokenCache.token;
  }
  const sa = readServiceAccount();
  const now = Math.floor(Date.now() / 1000);
  const tokenUri = sa.token_uri || "https://oauth2.googleapis.com/token";
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: "https://www.googleapis.com/auth/spreadsheets",
      aud: tokenUri,
      iat: now,
      exp: now + 3600,
    }),
  );
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claim}`);
  const signature = signer.sign(sa.private_key, "base64url");
  const assertion = `${header}.${claim}.${signature}`;
  const response = await fetch(tokenUri, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!response.ok) {
    throw new SheetRequestError("Google rejected the service account credentials.", 502);
  }
  const body = (await response.json()) as { access_token?: string; expires_in?: number };
  if (!body.access_token) {
    throw new SheetRequestError("Google did not return an access token.", 502);
  }
  tokenCache = {
    token: body.access_token,
    expiresAt: Date.now() + Math.max(60, body.expires_in ?? 3600) * 1000,
  };
  return body.access_token;
}

async function sheetsFetch(path: string, init?: RequestInit): Promise<Response> {
  const token = await accessToken();
  const response = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${SPREADSHEET_ID}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });
  return response;
}

async function readError(response: Response): Promise<never> {
  if (response.status === 403 || response.status === 404) {
    throw new SheetRequestError(
      "The service account cannot open this spreadsheet. Share the sheet with the service account email as an editor.",
      403,
    );
  }
  throw new SheetRequestError("Google Sheets request failed.", 502);
}

function rangePath(a1: string): string {
  return `/values/${encodeURIComponent(`${SHEET_TITLE}!${a1}`)}`;
}

export async function loadSheet(): Promise<{ headers: string[]; rows: SheetRow[] }> {
  const response = await sheetsFetch(
    `${rangePath("A:Q")}?valueRenderOption=FORMATTED_VALUE&majorDimension=ROWS`,
  );
  if (!response.ok) await readError(response);
  const body = (await response.json()) as { values?: unknown[][] };
  const values = body.values ?? [];
  if (values.length === 0) {
    throw new SheetRequestError("The sheet tab is empty.", 502);
  }
  const headers = HEADERS.map((key, index) => {
    const cell = values[0]?.[index];
    return cell == null || String(cell).trim() === "" ? key : String(cell);
  });
  const rows: SheetRow[] = [];
  for (let index = 1; index < values.length; index += 1) {
    const cells = values[index] ?? [];
    if (cells.every((cell) => cell == null || String(cell).trim() === "")) continue;
    rows.push(rowFromCells(index + 1, cells));
  }
  return { headers, rows };
}

async function readRow(rowNumber: number): Promise<SheetRow | null> {
  const response = await sheetsFetch(
    `${rangePath(`A${rowNumber}:Q${rowNumber}`)}?valueRenderOption=FORMATTED_VALUE&majorDimension=ROWS`,
  );
  if (!response.ok) await readError(response);
  const body = (await response.json()) as { values?: unknown[][] };
  const cells = body.values?.[0];
  if (!cells || cells.every((cell) => cell == null || String(cell).trim() === "")) return null;
  return rowFromCells(rowNumber, cells);
}

export function normalizeValues(input: unknown): Record<Header, string> {
  if (!input || typeof input !== "object") {
    throw new SheetRequestError("Row values are required.", 400);
  }
  const source = input as Record<string, unknown>;
  const values = emptyValues();
  for (const key of HEADERS) {
    const raw = source[key];
    values[key] = raw == null ? "" : String(raw).trim();
  }
  if (!values.name) {
    throw new SheetRequestError("name is required.", 400);
  }
  if (values.size_bytes && !/^\d+$/.test(values.size_bytes)) {
    throw new SheetRequestError("size_bytes must be a whole number.", 400);
  }
  if (values.modified_date && !/^\d{4}-\d{2}-\d{2}$/.test(values.modified_date)) {
    throw new SheetRequestError("modified_date must be YYYY-MM-DD.", 400);
  }
  if (values.url && !/^https?:\/\//i.test(values.url)) {
    throw new SheetRequestError("url must start with http:// or https://.", 400);
  }
  for (const key of HEADERS) {
    if (values[key].startsWith("=") || values[key].startsWith("+")) {
      throw new SheetRequestError(`${key} cannot start with a formula character.`, 400);
    }
  }
  return values;
}

function typedCells(values: Record<Header, string>): Array<string | number> {
  return cellsFromValues(values).map((value, index) => {
    const key = HEADERS[index];
    if (key === "size_bytes" && value !== "") return Number(value);
    return value;
  });
}

export async function updateRow(rowNumber: number, expectedFileId: string, values: Record<Header, string>): Promise<SheetRow> {
  if (!Number.isInteger(rowNumber) || rowNumber < 2 || rowNumber > 20000) {
    throw new SheetRequestError("rowNumber is out of range.", 400);
  }
  const current = await readRow(rowNumber);
  if (!current) {
    throw new SheetRequestError("That row is empty. Refresh and try again.", 409);
  }
  if (current.values.file_id !== expectedFileId) {
    throw new SheetRequestError("That row changed in the sheet. Refresh and try again.", 409);
  }
  const response = await sheetsFetch(
    `${rangePath(`A${rowNumber}:Q${rowNumber}`)}?valueInputOption=USER_ENTERED`,
    {
      method: "PUT",
      body: JSON.stringify({ values: [typedCells(values)] }),
    },
  );
  if (!response.ok) await readError(response);
  const saved = await readRow(rowNumber);
  if (!saved) throw new SheetRequestError("The row was written but could not be read back.", 502);
  return saved;
}

export async function appendRow(values: Record<Header, string>): Promise<SheetRow> {
  const response = await sheetsFetch(
    `${rangePath("A:Q")}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    {
      method: "POST",
      body: JSON.stringify({ values: [typedCells(values)] }),
    },
  );
  if (!response.ok) await readError(response);
  const body = (await response.json()) as { updates?: { updatedRange?: string } };
  const updatedRange = body.updates?.updatedRange ?? "";
  const match = updatedRange.match(/![A-Z]+(\d+)/);
  const rowNumber = match ? Number(match[1]) : NaN;
  if (!Number.isInteger(rowNumber)) {
    throw new SheetRequestError("The row was added but the sheet did not return its row number.", 502);
  }
  const saved = await readRow(rowNumber);
  if (!saved) throw new SheetRequestError("The row was added but could not be read back.", 502);
  return saved;
}

export function optionsFromRows(rows: SheetRow[]): Record<string, string[]> {
  const choiceKeys: Header[] = [
    "category",
    "mime_type",
    "original_folder",
    "topic",
    "has_people",
    "orientation",
    "quality",
    "usage_status",
    "wool",
  ];
  const options: Record<string, string[]> = {};
  for (const key of choiceKeys) {
    const set = new Set<string>();
    for (const row of rows) {
      const value = row.values[key];
      if (value) set.add(value);
    }
    options[key] = [...set].sort((a, b) => a.localeCompare(b));
  }
  return options;
}
