import { missingAuthConfig } from "../../../../lib/auth-config";
import { requireEditorUser } from "../../../../lib/editor-session";
import { json } from "../../../../lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  const missing = missingAuthConfig();
  if (missing.length > 0) {
    return json({ signedIn: false, error: `Sign-in is not configured. Set ${missing.join(" and ")}.` }, 503);
  }
  const user = await requireEditorUser();
  if (user instanceof Response) {
    if (user.status === 401) return json({ signedIn: false });
    return user;
  }
  return json({ signedIn: true, email: user.email });
}
