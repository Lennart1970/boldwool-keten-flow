# Supabase schema

SQL in `migrations/` records the live schema of project Boldwool Content Index (`mnhmmzybmhfvkjcbpttg`). The statements are idempotent (`IF NOT EXISTS`, `CREATE OR REPLACE`, `ON CONFLICT DO NOTHING`). Applying them again should not drop tables, wipe rows, or delete objects in bucket `boldwool-files`.

These files were added after the live database already had the schema. Do not treat a local apply as a reason to reset the live project.

## Migrations

| File | What it records |
| --- | --- |
| `20261220191128_content_index_schema.sql` | `public.items`, `public.settings`, indexes, RLS |
| `20261220191204_content_index_previews.sql` | `public.previews` |
| `20261221091200_add_storage_columns_to_items.sql` | Storage columns on `items`; private bucket `boldwool-files` (`public = false`) |
| `20261221092835_add_status_column_to_items.sql` | `items.status` |
| `20261221174428_add_content_sha256_to_items.sql` | `items.content_sha256` and index `items_content_sha256_idx` |
| `20261221174711_add_semantic_image_vectors.sql` | `vector` extension, `image_embedding vector(512)`, HNSW index, RPCs `match_similar_images` and `find_similar_to_item` |
| `20261222141609_add_semsim_group_to_items.sql` | Nullable `items.semsim_group` for the eight semantic image groups |
| `20261222152000_add_low_res_columns_to_items.sql` | Additive `low_res_*` columns on `items` for stored JPEG thumbnails |
| `20261225154500_documents_markdown.sql` | `public.documents` Markdown index and private bucket `boldwool-docs` |
| `20261225163000_documents_tsv_cap.sql` | Caps `documents.content_tsv` so very long Markdown stays under the 1 MB tsvector limit |

The storage-column migration is the only file whose timestamp is not already in live `schema_migrations`. Those columns and the private bucket were already live.

## App types

Generated TypeScript for `public` tables and the two similar-image RPCs lives in [`sheet-editor/lib/database.types.ts`](../sheet-editor/lib/database.types.ts).
