import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { missingAuthConfig, supabasePublishableKey, supabaseUrl } from "./auth-config";
import { WorkbookError } from "./errors";

export async function createAuthClient() {
  const missing = missingAuthConfig();
  if (missing.length > 0) {
    throw new WorkbookError(`Sign-in is not configured. Set ${missing.join(" and ")}.`, 503);
  }
  const cookieStore = await cookies();
  return createServerClient(supabaseUrl(), supabasePublishableKey(), {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Called from a Server Component. Proxy refreshes the session.
        }
      },
    },
  });
}
