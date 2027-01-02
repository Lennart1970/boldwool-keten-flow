import { addItem } from "./mcp-add-item";
import { updateItem } from "./mcp-update-item";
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
import {
  getPrompt,
  getWorker,
  listRuns,
  listWorkers,
  searchPrompts,
} from "./mcp-workers";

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
        "Index one new file from the Drive folder 00_Boldwool_All_Flat into the items table. Insert only: an existing drive_file_id or url returns already_indexed and is never overwritten. usage_status defaults to check_consent when has_people is yes, otherwise ok. Metadata of an existing item can be corrected with update_item; no delete exists.",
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
        usage_status: z.enum(["ok", "check_consent", "private", "to_be_deleted"]).optional(),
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
    "update_item",
    {
      description:
        "Update metadata of one existing index item, identified by file_id (same key as get_item). Only summary, tags, topic, wool, has_people, quality and usage_status are editable; at least one is required. Identity and system fields (name, url, drive_file_id, modified_date, mime_type, size_bytes, storage pointers) are never changed, and unknown or forbidden fields are rejected. An unknown file_id returns an error and inserts nothing. usage_status to_be_deleted marks an item for later removal and stays visible and filterable via search_items; it does not delete anything. No delete or bulk update exists. Returns status updated with the updated item.",
      inputSchema: z
        .object({
          file_id: z.string().describe("Stable file identifier, same key as get_item."),
          summary: z.string().max(2000).optional(),
          tags: z.string().max(1000).optional(),
          topic: z.string().max(200).optional(),
          wool: z.enum(["yes", "no"]).optional(),
          has_people: z.enum(["yes", "no"]).optional(),
          quality: z.enum(["hero", "usable", "reference"]).optional(),
          usage_status: z.enum(["ok", "check_consent", "private", "to_be_deleted"]).optional(),
          source: z.enum(["kiezel", "lennart"]).optional(),
          worker_id: z.string().optional().describe("Calling worker for the runs log; default W-02."),
          model: z.string().optional().describe("Model that executed the run, for the runs log."),
        })
        .strict(),
    },
    async (input) => {
      try {
        const result = await updateItem(input);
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

  server.registerTool(
    "list_workers",
    {
      description:
        "List Boldwool workers (built-in, configured and concept) with mandate, status and prompt version. Concept workers are data only and do not run. Read-only.",
      inputSchema: {
        status: z.enum(["concept", "active", "paused", "stopped"]).optional(),
        kind: z.enum(["built_in", "configured", "concept_squad"]).optional(),
        limit: z.number().int().optional().describe("Max workers (default 50, max 100)."),
      },
    },
    async (input) => {
      try {
        return toolJson(await listWorkers({ status: input.status, kind: input.kind }, input.limit));
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "get_worker",
    {
      description: "Fetch one worker by id (for example W-01) with mandate, boundaries and its most recent runs. Read-only.",
      inputSchema: {
        worker_id: z.string().describe("Worker id, for example W-01 or B-02."),
        runs_limit: z.number().int().optional().describe("Recent runs to include (default 10, max 100)."),
      },
    },
    async ({ worker_id, runs_limit }) => {
      try {
        return toolJson(await getWorker(worker_id, runs_limit));
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "search_prompts",
    {
      description:
        "Search approved prompt versions only. Draft and deprecated versions are never returned. Read-only.",
      inputSchema: {
        query: z.string().optional().describe("Free-text search across name, purpose and template."),
        name: z.string().optional().describe("Exact prompt name."),
        limit: z.number().int().optional().describe("Max prompts (default 50, max 100)."),
      },
    },
    async (input) => {
      try {
        return toolJson(await searchPrompts({ query: input.query, name: input.name }, input.limit));
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "get_prompt",
    {
      description: "Fetch one approved prompt version by id. Draft or deprecated versions are not returned. Read-only.",
      inputSchema: {
        prompt_id: z.string().describe("Prompt id, for example workshop-check-v1."),
      },
    },
    async ({ prompt_id }) => {
      try {
        return toolJson(await getPrompt(prompt_id));
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "list_runs",
    {
      description:
        "List worker runs, newest first, optionally filtered by worker_id and status. Each run records the exact prompt version and the model that executed it. Read-only.",
      inputSchema: {
        worker_id: z.string().optional(),
        status: z.enum(["running", "ok", "error", "waiting_approval"]).optional(),
        limit: z.number().int().optional().describe("Max runs (default 50, max 100)."),
      },
    },
    async (input) => {
      try {
        return toolJson(
          await listRuns({ worker_id: input.worker_id, status: input.status }, input.limit),
        );
      } catch (error) {
        return toolError(error);
      }
    },
  );

  return server;
}