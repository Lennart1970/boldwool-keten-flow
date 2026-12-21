export type CollectionDef = {
  id: string;
  slug: string;
  title: string;
  description: string;
  /** Editor row numbers when the collection was defined (name, file_id sort). */
  sourceRows: number[];
  fileIds: string[];
};

/** Collection 1 — curated index rows (name, file_id sort). */
export const COLLECTION_1: CollectionDef = {
  id: "1",
  slug: "1",
  title: "Collection 1",
  description: "Selected index photos from the wash rig, demos, and gatherings.",
  sourceRows: [60, 62, 91, 146, 151, 157, 168, 197, 538, 1434, 1435, 1437],
  fileIds: [
    "1G2LsZOF2bUSfR9PirLfUuNGjq67WGCkH",
    "1QKJYDaLvGXiXh6vG_k5CjyJMYcFuqIhy",
    "1aVq27KicxrvUm3qI300pkqng2JaEih0C",
    "1oGHye2RH-3k-I-pAqvbzgnKvepRefAnb",
    "1MjOAdfrttaTG7b8mtKnXNIK_zJb6eahL",
    "1zo1-dn6ioFTGC3Kd01ZvB2Nvpl5HYmWI",
    "1u4j15Gd_omAdCJVqgO5rDzW9-LnreoGi",
    "15MxvhhyVHc6jqeu3AhTP6Of1VJKi5XB0",
    "1TAWoQeero2E7etHo8w4G9a_0D4cFx7qr",
    "1DJ764D09t7OqCKrGTQfbGiL_j3AVNXdb",
    "1h-YjbpEY6px7mrlNs0DvokBUr25Qca1n",
    "1oFTCU-iFZV2t11gDT6OTNzc71T7hkUdM",
  ],
};

const BY_SLUG: Record<string, CollectionDef> = {
  [COLLECTION_1.slug]: COLLECTION_1,
};

export function collectionBySlug(slug: string): CollectionDef | null {
  const key = slug.trim();
  return BY_SLUG[key] ?? null;
}

export const COLLECTION_TAG = "collection-1";