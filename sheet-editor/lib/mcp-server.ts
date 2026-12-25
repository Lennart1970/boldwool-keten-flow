import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  findSimilar,
  getItem,
  listFacets,
  McpItemError,
  searchItems,
  type McpSearchFilters,
} from "./mcp-items";
import { DOC_INLINE_CHAR_LIMIT, getDoc, listDocFacets, searchDocs } from "./mcp-docs";

const filterSchema = {
  query: z.string().optional().describe("Free-text search across name, summary, tags, and topic."),
  category: z.string().optional(),
  topic: z.string().optional(),
  quality: z.string().optional(),
  usage_status: z.string().optional(),
  wool: z.string().optional(),
  has_people: z.string().optional(),
  orientation: z.string().optional(),
  semsim_group: z.string().optional(),
  mime_type: z.string().optional(),
};

function toolJson(data: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
    structuredContent: data as Record<string, unknown>,
  };
}

function toolError(error: unknown) {
  const message =
    error instanceof McpItemError
      ? error.message
      : error instanceof Error
        ? error.message
        : "Unexpected error.";
  const isNotFound = error instanceof McpItemError && error.status === 404;
  return {
    isError: true as const,
    content: [{ type: "text" as const, text: message }],
    ...(isNotFound ? {} : {}),
  };
}

export function createBoldwoolMcpServer(): McpServer {
  const server = new McpServer(
    {
      name: "boldwool-content-index",
      version: "1.0.0",
    },
    {
      capabilities: {
        tools: {},
      },
    },
  );

  server.registerTool(
    "search_items",
    {
      description:
        "Search the Boldwool content index with optional filters and cursor pagination. Returns safe metadata and time-limited thumbnail URLs.",
      inputSchema: {
        ...filterSchema,
        cursor: z.string().optional().describe("Opaque pagination cursor from a previous search_items response."),
        limit: z.number().int().optional().describe("Page size (default 60, max 60)."),
      },
    },
    async (input) => {
      try {
        const filters: McpSearchFilters = {
          query: input.query,
          category: input.category,
          topic: input.topic,
          quality: input.quality,
          usage_status: input.usage_status,
          wool: input.wool,
          has_people: input.has_people,
          orientation: input.orientation,
          semsim_group: input.semsim_group,
          mime_type: input.mime_type,
        };
        const result = await searchItems(filters, input.cursor, input.limit);
        return toolJson(result);
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "get_item",
    {
      description: "Fetch one index item by file_id with preview, file, and drive URLs when available.",
      inputSchema: {
        file_id: z.string().describe("Stable file identifier."),
      },
    },
    async ({ file_id }) => {
      try {
        const item = await getItem(file_id);
        return toolJson({ item });
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "list_facets",
    {
      description: "Distinct value counts for common filter fields (cached ~10 minutes).",
      inputSchema: {},
    },
    async () => {
      try {
        const facets = await listFacets();
        return toolJson({ facets });
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "find_similar",
    {
      description:
        "Find visually similar images to a given file_id using stored embeddings. Returns the same safe item shape as search_items plus similarity scores.",
      inputSchema: {
        file_id: z.string().describe("Source file_id with an embedding."),
        match_count: z.number().int().optional().describe("Max results (default 12, max 60)."),
      },
    },
    async ({ file_id, match_count }) => {
      try {
        const items = await findSimilar(file_id, match_count);
        return toolJson({ items });
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "search_docs",
    {
      description:
        "Search Google Docs stored as Markdown. Free text matches name, summary, tags, and document text. Filters: topic, usage_status. Cursor pagination. Limit default 20, max 60. Returns metadata and the Drive URL. Full text is not included. Documents with usage_status private are omitted.",
      inputSchema: {
        query: z.string().optional().describe("Free-text search across name, summary, tags, and Markdown content."),
        topic: z.string().optional(),
        usage_status: z.string().optional(),
        cursor: z.string().optional().describe("Opaque pagination cursor from a previous search_docs response."),
        limit: z.number().int().optional().describe("Page size (default 20, max 60)."),
      },
    },
    async (input) => {
      try {
        const result = await searchDocs(
          { query: input.query, topic: input.topic, usage_status: input.usage_status },
          input.cursor,
          input.limit,
        );
        return toolJson(result);
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "get_doc",
    {
      description: `Fetch one Google Doc by file_id. Returns metadata and Markdown with headings preserved. Documents longer than ${DOC_INLINE_CHAR_LIMIT} characters return the first ${DOC_INLINE_CHAR_LIMIT} characters plus a signed Markdown URL that expires in about 1 hour. Private documents are not returned.`,
      inputSchema: {
        file_id: z.string().describe("Drive file id of the Google Doc."),
      },
    },
    async ({ file_id }) => {
      try {
        const doc = await getDoc(file_id);
        return toolJson({ doc });
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "list_doc_facets",
    {
      description: "Document counts per topic and usage_status (cached ~10 minutes). Private documents are omitted.",
      inputSchema: {},
    },
    async () => {
      try {
        const facets = await listDocFacets();
        return toolJson({ facets });
      } catch (error) {
        return toolError(error);
      }
    },
  );

  return server;
}