import { requireEditorUser } from "./editor-session";
import { WorkbookError } from "./errors";

export async function guardWrite(_request: Request): Promise<string | Response> {
  const user = await requireEditorUser();
  if (user instanceof Response) return user;
  return user.id;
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
