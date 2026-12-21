import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { WorkbookError } from "./errors";

export const SUPABASE_URL_VAR = "SUPABASE_URL";
export const SUPABASE_KEY_VAR = "SUPABASE_SERVICE_ROLE_KEY";

export function missingSupabaseConfig(): string[] {
  const missing: string[] = [];
  if (!process.env.SUPABASE_URL?.trim()) missing.push(SUPABASE_URL_VAR);
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) missing.push(SUPABASE_KEY_VAR);
  return missing;
}

export function supabaseAdmin(): SupabaseClient {
  const missing = missingSupabaseConfig();
  if (missing.length > 0) {
    throw new WorkbookError(
      `Supabase is not configured. Set ${missing.join(" and ")}.`,
      503,
    );
  }
  return createClient(process.env.SUPABASE_URL!.trim(), process.env.SUPABASE_SERVICE_ROLE_KEY!.trim(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
