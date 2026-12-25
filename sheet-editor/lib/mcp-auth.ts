const UNAUTHORIZED = Response.json(
  { error: "Unauthorized." },
  { status: 401, headers: { "cache-control": "private, no-store" } },
);

const NOT_CONFIGURED = Response.json(
  { error: "MCP is not configured." },
  { status: 503, headers: { "cache-control": "private, no-store" } },
);

/** Returns a 401/503 Response when auth fails; null when the request may proceed. */
export function requireMcpApiKey(request: Request): Response | null {
  const expected = process.env.MCP_API_KEY?.trim();
  if (!expected) return NOT_CONFIGURED;
  const header = request.headers.get("authorization")?.trim() ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match || match[1] !== expected) return UNAUTHORIZED;
  return null;
}