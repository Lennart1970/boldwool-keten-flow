# Sheet editor

Small editor for the Boldwool content index. It loads rows from Supabase table `items` and saves edits back to that table.

The public repo does not include index row contents. Do not commit secrets or the workbook.

Live schema for `public.items` is recorded in [`../supabase/migrations`](../supabase/migrations). Besides the editor columns, each row can also have `status`, `content_sha256`, storage fields (`storage_bucket`, `storage_path`, `storage_mime_type`, `storage_size_bytes`, `storage_synced_at`, `storage_error`), and image-vector fields (`image_embedding`, `image_embedding_model`). Images with an embedding can also have `semsim_group`. Similar-image lookups use RPCs `match_similar_images` and `find_similar_to_item`. Types for those columns and RPCs are in `lib/database.types.ts`. Stored files stay in the private bucket `boldwool-files`.

## Columns

The editor shows `file_id`, `name`, `url`, `category`, `mime_type`, `size_bytes`, `modified_date`, `original_folder`, `original_path`, `summary`, `topic`, `has_people`, `orientation`, `quality`, `tags`, `usage_status`, `wool`, and `semsim_group`.

Category and topic choices include `test`, even when no row currently uses that value. Topic choices also include `bodywarmer`, `arnhem`, and `woollen hat`. SemSim choices are `Bodywarmers`, `Felt textiles`, `Graphics and posters`, `Notes and orders`, `People and farm`, `Raw wool`, and `Sneakers`. `semsim_group` is separate from `category` and `topic`.

On each card, in the row editor, and in the category, topic, and SemSim filters, those fields are sets of buttons. The category, topic, and SemSim filters also have exclude buttons. An included value shows only matching rows. An excluded value hides matching rows. More than one value can be excluded at the same time. Category choices are the category values already in the index, plus `test` and Archive. Topic choices are the topic values already in the index, plus `test`, `bodywarmer`, `arnhem`, and `woollen hat`. Choosing a category or topic button on a card saves that field the same way the previous dropdown did. Archive saves `archive` in the category field, replacing the previous category. The index has no separate archive column. A row keeps its other fields when its category or topic changes. Existing values stay available, including values that no longer match the current button list.

## File previews

When a row's file is stored in the private Supabase bucket `boldwool-files`, the card and the row editor show Preview. Preview opens the stored file in the editor. Images, PDFs, video, audio, and text can be shown in the browser. Other stored types can still be opened from that panel.

When a row is an image, the list and collection grid ask the server for a low-resolution thumbnail. If a low-res copy is stored, the card uses that copy. If no low-res copy exists yet, the server falls back to the existing preview: the stored file when that file is an image, otherwise the cached preview from `previews` when one is present. The row editor image and the Preview panel still use the existing full-file preview. HEIC and HEIF images are converted to JPEG for the thumbnail and the preview panel. The original stored file is unchanged.

Low-res copies are JPEG files with a longest edge of 480 pixels. They live in the private bucket `boldwool-files` under `_lowres/{file_id}.jpg`. `items.low_res_path` records that object. Original `storage_path` objects are never overwritten.

`GET /api/low-res` reports how many stored images still need a low-res copy. `POST /api/low-res` defaults to a dry run. To generate copies, send `{ "dryRun": false, "limit": 10 }`. Each run writes at most 25 new objects and skips files that already have a low-res copy. Apply `supabase/migrations/20261222152000_add_low_res_columns_to_items.sql` before a live generate.

Rows whose file is not in Supabase still show Open file, which opens the row URL in a new tab.

Non-image rows show a Google Drive link on the card and in the row editor when `url` is a Drive or Docs location (`drive.google.com` or `docs.google.com`). The link uses that stored URL. Stored non-image rows keep Preview and also show the Drive link. Image rows keep the current thumbnail and Preview behavior. If a non-image row has no Drive location, the editor shows no Drive link and does not build one from `file_id`.

## Load and save

The server reads `SUPABASE_URL` and `SUPABASE_SECRET_KEY` from the environment. The secret key stays on the server and is sent only on the `apikey` header. If either variable is missing, the editor says so and does not invent rows. Viewing can still load when those values are present, even if sign-in is not configured yet. Writes then fail until sign-in is configured.

## Sign-in

The editor uses Supabase Auth. Viewing, filtering, preview, collection pages, and file reads stay open without sign-in. Adding a row, saving a row, and other index writes require a signed-in session. Unsigned write requests get `401`. The secret key stays on the server. The browser never receives it.

Sign-in also needs `SUPABASE_PUBLISHABLE_KEY`. That publishable key stays on the server. The login form posts email and password to `/api/auth/login`. The server sets a cookie session. `/api/auth/logout` clears it.

Optional `EDITOR_ALLOWED_EMAILS` is a comma-separated list. When it is set, only those emails can use the editor. When it is empty, any signed-in Auth user can use the editor.

This editor does not create accounts and has no sign-up form. Create the user in the Supabase dashboard, with email confirmed. Turn off public sign-ups in Authentication settings so a stranger cannot register and then sign in.

After a deploy, set the Auth Site URL to the editor URL and add that URL to the Auth redirect list.

## MCP documents

`POST /mcp` keeps the existing read-only tools and adds `search_docs`, `get_doc`, and `list_doc_facets`. The same `Authorization: Bearer <MCP_API_KEY>` check applies. Document tools never return rows with `usage_status = private`, and they never return deleted rows.

Google Docs are exported to Markdown and stored in the private bucket `boldwool-docs` at `docs/<file_id>.md`. Metadata and the Markdown text live in `public.documents`. `search_docs` returns metadata only. `get_doc` returns Markdown up to 80,000 characters. Longer documents also get a signed URL that expires in about 1 hour.

Run the sync by hand. It is not part of the `/mcp` request path:

```bash
node scripts/sync-docs.mjs
```

The script needs `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, and Google credentials in the environment: either `GOOGLE_SERVICE_ACCOUNT_JSON`, or `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, and `GOOGLE_OAUTH_REFRESH_TOKEN`. A second run skips documents whose Drive `modifiedTime` is unchanged and whose Markdown object is already in `boldwool-docs`. Documents that disappear from Drive are marked `deleted = true`.

The full-text vector indexes the name, summary, tags, topic, and the first 200,000 characters of the Markdown. `search_docs` still matches the full stored text.

## Local

```bash
npm install
npm run dev
```

Open http://127.0.0.1:4317
