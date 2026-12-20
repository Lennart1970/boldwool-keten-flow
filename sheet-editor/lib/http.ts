import { requireIdentity } from "../cursor/identity";
import { WorkbookError } from "./workbook";

export async function viewerSub(request: Request): Promise<string | Response> {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  return identity.sub;
}

export async function guardWrite(request: Request): Promise<string | Response> {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  if (identity.stage === "preview") {
    return json({ error: "Preview cannot change the workbook." }, 403);
  }
  return identity.sub;
}

export function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}

export function errorResponse(error: unknown): Response {
  if (error instanceof WorkbookError) {
    return json({ error: error.message }, error.status);
  }
  return json({ error: "Unexpected server error." }, 500);
}

export async function readJson(request: Request): Promise<unknown> {
  const text = await request.text();
  if (text.length > 40_000) {
    throw new WorkbookError("Request body is too large.", 413);
  }
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new WorkbookError("Request body must be JSON.");
  }
}
