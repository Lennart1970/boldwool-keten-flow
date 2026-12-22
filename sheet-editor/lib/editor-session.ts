import { emailAllowed, missingAuthConfig } from "./auth-config";
import { createAuthClient } from "./supabase-auth";

export type EditorUser = {
  id: string;
  email: string;
};

function authJson(data: unknown, status: number): Response {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}

export async function requireEditorUser(): Promise<EditorUser | Response> {
  const missing = missingAuthConfig();
  if (missing.length > 0) {
    return authJson({ error: `Sign-in is not configured. Set ${missing.join(" and ")}.` }, 503);
  }
  const supabase = await createAuthClient();
  const { data, error } = await supabase.auth.getUser();
  const user = data.user;
  if (error || !user || user.is_anonymous) {
    return authJson({ error: "Sign in required." }, 401);
  }
  const email = (user.email ?? "").trim();
  if (!email) {
    return authJson({ error: "Sign in required." }, 401);
  }
  if (!emailAllowed(email)) {
    return authJson({ error: "This account cannot use the editor." }, 403);
  }
  return { id: user.id, email };
}
