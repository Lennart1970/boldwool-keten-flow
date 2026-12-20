# Sheet editor

Small editor for the Boldwool file-index Google Sheet. It reads and writes the live spreadsheet. It does not keep a local copy of the rows.

## Columns

Tab `00_Index_All_Flat`:

`name`, `file_id`, `url`, `category`, `mime_type`, `size_bytes`, `modified_date`, `original_folder`, `original_path`, `summary`, `topic`, `has_people`, `orientation`, `quality`, `tags`, `usage_status`, `wool`

## Writes

The server uses the Google Sheets API with a service account stored in `GOOGLE_SERVICE_ACCOUNT_JSON`. Share the spreadsheet with that service account as an editor. The browser never receives the credential.

Without that secret, the app shows a connection message and does not invent rows.

## Local

```bash
npm install
npm run dev
```

Open http://127.0.0.1:4317
