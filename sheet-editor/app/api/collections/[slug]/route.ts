import { collectionBySlug } from "../../../../lib/collections";
import { errorResponse, json, viewerSub } from "../../../../lib/http";
import { loadItemsByFileIds } from "../../../../lib/items";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ slug: string }> };

export async function GET(request: Request, context: RouteContext) {
  const sub = await viewerSub(request);
  if (sub instanceof Response) return sub;
  try {
    const { slug } = await context.params;
    const collection = collectionBySlug(slug);
    if (!collection) {
      return json({ error: "Collection not found." }, 404);
    }
    const items = await loadItemsByFileIds(collection.fileIds);
    return json({
      id: collection.id,
      slug: collection.slug,
      title: collection.title,
      description: collection.description,
      sourceRows: collection.sourceRows,
      items,
    });
  } catch (error) {
    return errorResponse(error);
  }
}