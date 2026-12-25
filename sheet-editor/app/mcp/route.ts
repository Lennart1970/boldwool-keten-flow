import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createBoldwoolMcpServer } from "../../lib/mcp-server";
import { requireMcpApiKey } from "../../lib/mcp-auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function handleMcp(request: Request): Promise<Response> {
  const denied = requireMcpApiKey(request);
  if (denied) return denied;

  const transport = new WebStandardStreamableHTTPServerTransport({
    enableJsonResponse: true,
  });
  const server = createBoldwoolMcpServer();
  await server.connect(transport);
  const response = await transport.handleRequest(request);
  queueMicrotask(() => {
    void transport.close();
    void server.close();
  });
  return response;
}

export async function POST(request: Request) {
  try {
    return await handleMcp(request);
  } catch {
    return Response.json(
      {
        jsonrpc: "2.0",
        error: { code: -32603, message: "Internal server error" },
        id: null,
      },
      { status: 500 },
    );
  }
}

export async function GET(request: Request) {
  const denied = requireMcpApiKey(request);
  if (denied) return denied;
  return Response.json(
    {
      jsonrpc: "2.0",
      error: { code: -32000, message: "Use POST for MCP requests." },
      id: null,
    },
    { status: 405, headers: { "cache-control": "private, no-store" } },
  );
}

export async function DELETE(request: Request) {
  const denied = requireMcpApiKey(request);
  if (denied) return denied;
  return Response.json(
    {
      jsonrpc: "2.0",
      error: { code: -32000, message: "Session DELETE is not used in stateless mode." },
      id: null,
    },
    { status: 405, headers: { "cache-control": "private, no-store" } },
  );
}