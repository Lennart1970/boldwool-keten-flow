# Sheet editor

Small editor for the Boldwool content index. It loads rows from Supabase table `items` and saves edits back to that table.

The public repo does not include index row contents. Do not commit secrets or the workbook.

## Columns

The editor shows `file_id`, `name`, `url`, `category`, `mime_type`, `size_bytes`, `modified_date`, `original_folder`, `original_path`, `summary`, `topic`, `has_people`, `orientation`, `quality`, `tags`, `usage_status`, and `wool`.

Category and topic choices include `test`, even when no row currently uses that value.

## Image previews

When a row is an image, the list and the row editor ask the server for a preview. The server returns the stored preview from `previews` when one is present. If no stored preview is available, the editor shows a short fallback message instead of a broken image.

## Load and save

The server reads `SUPABASE_URL` and `SUPABASE_SECRET_KEY` from the environment. The secret key stays on the server and is sent only on the `apikey` header. If either variable is missing, the editor says so and does not invent rows.

Anyone who can open the editor can load and change index rows. The public deployment has no sign-in.

## Local

```bash
npm install
npm run dev
```

Open http://127.0.0.1:4317
