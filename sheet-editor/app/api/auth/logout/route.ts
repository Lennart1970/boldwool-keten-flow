import { missingAuthConfig } from "../../../../lib/auth-config";
import { errorResponse, json } from "../../../../lib/http";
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
      throw new WorkbookError("Sign-out must come from this editor.", 403);
    }
    if (missingAuthConfig().length === 0) {
      const supabase = await createAuthClient();
      await supabase.auth.signOut();
    }
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
