import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { WorkbookError } from "./errors";

export const SUPABASE_URL_VAR = "SUPABASE_URL";
export const SUPABASE_KEY_VAR = "SUPABASE_SECRET_KEY";

function secretKey(): string {
  return process.env.SUPABASE_SECRET_KEY?.trim() ?? "";
}

export function missingSupabaseConfig(): string[] {
  const missing: string[] = [];
  if (!process.env.SUPABASE_URL?.trim()) missing.push(SUPABASE_URL_VAR);
  if (!secretKey()) missing.push(SUPABASE_KEY_VAR);
  return missing;
}

function fetchWithSecretKey(key: string): typeof fetch {
  return async (input, init) => {
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    headers.set("apikey", key);
    const authorization = headers.get("Authorization");
    if (authorization === `Bearer ${key}`) headers.delete("Authorization");
    return fetch(input, { ...init, headers });
  };
}

export function supabaseAdmin(): SupabaseClient<Database> {
  const missing = missingSupabaseConfig();
  if (missing.length > 0) {
    throw new WorkbookError(
      `Supabase is not configured. Set ${missing.join(" and ")}.`,
      503,
    );
  }
  const key = secretKey();
  if (!key.startsWith("sb_secret_")) {
    throw new WorkbookError("SUPABASE_SECRET_KEY must be a Supabase secret key.", 503);
  }
  return createClient(process.env.SUPABASE_URL!.trim(), key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: fetchWithSecretKey(key) },
  });
}
