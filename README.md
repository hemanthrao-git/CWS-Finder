# CWS Finder

CWS Finder searches wildlife media and approved documents indexed in Supabase. Access requires a Supabase Auth account on the server's reader or admin allowlist.

See [DEPLOYMENT.md](DEPLOYMENT.md) for authentication, database migration and Render setup. Run `migrations/001_search.sql` in Supabase before using search with the connected database.

## Google Drive folders and upload form

Sign in with a Google account that has the appropriate access. Contact the folder owner if you cannot open a link.

| Link | What to do |
|---|---|
| [01_Upload_Dropzone](https://drive.google.com/drive/folders/1VirjU0OGn8ebObjAw4bjYuMoARHNg6Im?usp=sharing) | Upload new photos, videos or drafts using **New → File upload**. |
| [02_Media_Archive](https://drive.google.com/drive/folders/1c9_L57z3lz3l1CuqQq_-hHd2d2dxRI2M?usp=sharing) | Browse existing archived media. Ask the archive owner before moving or deleting files. |
| [03_Approved_Docs](https://drive.google.com/drive/folders/1tCgKdJcRJ06ZMlyJ_O-2rekCoFaqqJ8d?usp=sharing) | View approved research documents. Upload confirmed final reports only after approval from your CWS contact. |
| [Google Form](https://docs.google.com/forms/d/e/1FAIpQLSdNcEU2Mksi4It83cqL1c5tODWIpOn_ZdbdEwY0pXv2Y1Mb5w/viewform?usp=dialog) | Submit one response per uploaded file. Enter the exact original filename, credit, programme, location and usage rights. |

After uploading and submitting the form, allow the next five-minute Apps Script trigger to run, then refresh CWS Finder. Files with missing details may appear in **Review Queue**. The script owner can check Apps Script **Executions** for indexing errors.

## Search

1. Start the website with `npm run dev`.
2. Open [CWS Finder](http://localhost:3000).
3. Open **Search** and clear filters. Search for a filename, species or location. For tiger photos from Bandipur, use Species and Place filters and select Photo.
4. Open a result to view its Drive link. Use **Review Queue** to correct flagged metadata.
5. Open **Fact Answers** for questions about approved documents with extracted text, a document date and an original link. Unsupported questions return “I do not know.”

## Run locally

Install Node.js and run `npm ci`, then `npm run dev`. Open http://localhost:3000 and sign in with an allowlisted account. The server reads `.env.local` and `.env`. See [DEPLOYMENT.md](DEPLOYMENT.md) for required settings.

Set `SUPABASE_URL`, `SUPABASE_KEY`, `SUPABASE_PUBLISHABLE_KEY` and `CWS_ADMIN_USER_IDS`. Optionally set `CWS_READER_USER_IDS` and `GEMINI_API_KEY`. Keep secrets private and out of version control.

## Connect Google Drive and Supabase

1. Run `supabase_schema.sql` in the Supabase SQL Editor for a new project. For an existing project, add the document date column with `alter table public.assets add column if not exists doc_date date;` and grant backend privileges using the grants at the end of the schema.
2. In Google Apps Script, place `Code.gs` and `Backfill.gs` in the same project. Enable the Drive API advanced service.
3. Set these Script Properties in Project Settings.

| Property | Value |
|---|---|
| UPLOAD_FOLDER_ID | 1VirjU0OGn8ebObjAw4bjYuMoARHNg6Im |
| APPROVED_FOLDER_ID | 1tCgKdJcRJ06ZMlyJ_O-2rekCoFaqqJ8d |
| FORM_SHEET_ID | 1IKJoAK5ukoSnEYHYKqdkDLU4TqNppEhctdAR-nC58_c |
| SUPABASE_URL | https://iptkxcyqupcfoqtynvrd.supabase.co |
| SUPABASE_KEY | Your server secret key |
| GEMINI_API_KEY | Your Gemini key |
| GEMINI_MODEL | gemini-3.5-flash-lite |

Confirm the sheet ID in **Google Form → Responses → View in Sheets**. The script owner needs spreadsheet and folder access.

4. Run `checkIndexerSetup` and authorize access. Run `watchUploadFolder` and inspect its execution log.
5. Add a time trigger for `watchUploadFolder` every five minutes. Run `runBackfillBatch` for existing files. Use `resetBackfillCursor` to restart an old cursor if necessary.

The Drive script currently uses video thumbnails for tagging and supports Google Docs and plain text extraction. PDF extraction and video frame analysis require further work. For fact search, provide verified document dates and links during document ingestion. The synthetic demo is available in Fact Answers.

## Troubleshooting

If a file is missing, inspect Apps Script Executions for its file ID and errors. Check that Supabase and the website use the same project. A missing response sheet produces a review flag. If an older script renamed a file before indexing, restore its original filename to match the form response.

If Supabase reports 42501, apply the service role grants in the schema. If it reports PGRST125, check the project URL. Rotate any keys previously shared publicly.

## Fact search test record

The following results were recorded using synthetic fixtures. They are not CWS approved research.

| Query or case | Expected | Recorded result |
|---|---|---|
| How many camera stations are in the demo Bandipur survey? | Sourced answer | 12 camera stations, Demo survey summary, 2025-01-15, linked source |
| How many elephants live in Bandipur? | Unknown | I do not know |
| Unapproved draft only | Unknown | I do not know |
| Missing date | Unknown | I do not know |
| Missing link | Unknown | I do not know |
| Invalid date | Unknown | I do not know |
| Conflicting evidence | Unknown | I do not know |
