import { requireIdentity } from "../cursor/identity";
import { SheetConfigError, SheetRequestError } from "./sheets";

export async function guard(request: Request, write = false): Promise<Response | null> {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  if (write && identity.stage === "preview") {
    return json({ error: "Preview cannot write to the live sheet." }, 403);
  }
  return null;
}

export function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}

export function errorResponse(error: unknown): Response {
  if (error instanceof SheetConfigError || error instanceof SheetRequestError) {
    return json({ error: error.message }, error.status);
  }
  return json({ error: "Unexpected server error." }, 500);
}

export async function readJson(request: Request): Promise<unknown> {
  const text = await request.text();
  if (text.length > 40_000) {
    throw new SheetRequestError("Request body is too large.", 413);
  }
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new SheetRequestError("Request body must be JSON.", 400);
  }
}
