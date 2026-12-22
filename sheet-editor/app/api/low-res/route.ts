import { errorResponse, guardWrite, json, readJson, viewerSub } from "../../../lib/http";
import { generateLowResBatch, countLowResStatus } from "../../../lib/low-res";
import { WorkbookError } from "../../../lib/items";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const sub = await viewerSub(request);
  if (sub instanceof Response) return sub;
  try {
    return json(await countLowResStatus());
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  const sub = await guardWrite(request);
  if (sub instanceof Response) return sub;
  try {
    const body = (await readJson(request)) as { limit?: unknown; dryRun?: unknown };
    const dryRun = body.dryRun !== false;
    const limit = body.limit == null ? 10 : Number(body.limit);
    if (body.limit != null && (!Number.isInteger(limit) || limit < 1)) {
      throw new WorkbookError("limit must be a positive integer.");
    }
    const result = await generateLowResBatch({ limit, dryRun });
    if (!dryRun && !result.schemaReady) {
      throw new WorkbookError("Low-resolution columns are not in the database yet.", 503);
    }
    return json(result);
  } catch (error) {
    return errorResponse(error);
  }
}
