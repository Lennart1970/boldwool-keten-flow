# Sheet editor

Small editor for the Boldwool file-index workbook. Open `00_Index_All_Flat.xlsx`, change column values or add a row, then download the updated workbook.

The public repo does not include the workbook. Do not commit it.

## Columns

Tab `00_Index_All_Flat`. The editor uses the header row in the uploaded file. That file currently includes:

`name`, `file_id`, `url`, `status`, `category`, `mime_type`, `size_bytes`, `modified_date`, `original_folder`, `original_path`, `summary`, `topic`, `has_people`, `orientation`, `quality`, `tags`, `usage_status`, `wool`

## Image previews

When a row is an image, the list and the row editor ask the local editor for a preview. The editor serves a thumbnail fetched with the connected Google Drive access. Drive files stay private. If the thumbnail is not available, the editor shows a short fallback message instead of a broken image.

## Load and save

The browser uploads the workbook to the server. Edits are written into an in-memory working copy. Download saves that copy as an `.xlsx` file. The original upload is not overwritten.

For a local run, set `WORKBOOK_PATH` to a copy of the workbook. The server reads that copy and still does not write back to it.

## Local

```bash
npm install
npm run dev
```

Open http://127.0.0.1:4317
