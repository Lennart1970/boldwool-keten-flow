export const SUPABASE_URL_VAR = "SUPABASE_URL";
export const SUPABASE_PUBLISHABLE_KEY_VAR = "SUPABASE_PUBLISHABLE_KEY";
export const EDITOR_ALLOWED_EMAILS_VAR = "EDITOR_ALLOWED_EMAILS";

export function supabaseUrl(): string {
  return process.env.SUPABASE_URL?.trim() ?? "";
}

export function supabasePublishableKey(): string {
  return process.env.SUPABASE_PUBLISHABLE_KEY?.trim() ?? "";
}

export function missingAuthConfig(): string[] {
  const missing: string[] = [];
  if (!supabaseUrl()) missing.push(SUPABASE_URL_VAR);
  if (!supabasePublishableKey()) missing.push(SUPABASE_PUBLISHABLE_KEY_VAR);
  return missing;
}

export function allowedEditorEmails(): string[] {
  return (process.env.EDITOR_ALLOWED_EMAILS ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
}

export function emailAllowed(email: string): boolean {
  const allowed = allowedEditorEmails();
  if (allowed.length === 0) return true;
  return allowed.includes(email.trim().toLowerCase());
}
