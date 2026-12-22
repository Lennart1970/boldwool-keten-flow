import { emailAllowed, missingAuthConfig } from "../../../../lib/auth-config";
import { errorResponse, json, readJson } from "../../../../lib/http";
import { createAuthClient } from "../../../../lib/supabase-auth";
import { WorkbookError } from "../../../../lib/errors";

export const dynamic = "force-dynamic";

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const host = request.headers.get("host");
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  try {
    if (!sameOrigin(request)) {
      throw new WorkbookError("Sign-in must come from this editor.", 403);
    }
    const missing = missingAuthConfig();
    if (missing.length > 0) {
      throw new WorkbookError(`Sign-in is not configured. Set ${missing.join(" and ")}.`, 503);
    }
    const body = (await readJson(request)) as { email?: unknown; password?: unknown };
    const email = typeof body.email === "string" ? body.email.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!email || !password) {
      throw new WorkbookError("Email and password are required.");
    }
    const supabase = await createAuthClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data.user) {
      return json({ error: "Email or password is incorrect." }, 401);
    }
    const signedInEmail = (data.user.email ?? "").trim();
    if (!signedInEmail || data.user.is_anonymous || !emailAllowed(signedInEmail)) {
      await supabase.auth.signOut();
      return json({ error: "This account cannot use the editor." }, 403);
    }
    return json({ ok: true, email: signedInEmail });
  } catch (error) {
    return errorResponse(error);
  }
}
