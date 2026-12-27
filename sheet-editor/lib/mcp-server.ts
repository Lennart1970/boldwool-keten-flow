import { addItem } from "./mcp-add-item";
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
    "add_item",
    {
      description:
        "Index one new file from the Drive folder 00_Boldwool_All_Flat into the items table. Insert only: an existing drive_file_id or url returns already_indexed and is never overwritten. usage_status defaults to check_consent when has_people is yes, otherwise ok. No update or delete exists.",
      inputSchema: {
        name: z.string().describe("File name."),
        url: z.string().describe("Drive https link to the file."),
        drive_file_id: z.string().describe("Google Drive file id; stored as file_id."),
        summary: z.string().optional(),
        tags: z.string().optional(),
        topic: z.string().optional(),
        wool: z.enum(["yes", "no"]).optional().describe("Default no."),
        has_people: z.enum(["yes", "no"]).optional(),
        quality: z.enum(["hero", "usable", "reference"]).optional(),
        usage_status: z.enum(["ok", "check_consent", "private"]).optional(),
        storage_bucket: z.string().optional(),
        storage_path: z.string().optional(),
        preview_path: z.string().optional(),
        low_res_path: z.string().optional(),
        mime_type: z.string().optional(),
        size_bytes: z.number().int().nonnegative().optional(),
        source: z.enum(["kiezel", "lennart"]).optional(),
        worker_id: z.string().optional().describe("Calling worker for the runs log; default W-02."),
        model: z.string().optional().describe("Model that executed the run, for the runs log."),
      },
    },
    async (input) => {
      try {
        const result = await addItem(input);
        return toolJson(result);
      } catch (error) {
        return toolError(error);
      }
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

  return server;
}