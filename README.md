# CWS Finder

A wildlife media and research-document search prototype for the Centre for Wildlife Studies. The application indexes Drive metadata in Supabase, supports filtered search and provides sourced fact lookup with a human review step.

## Features

- Search photos, videos and documents by metadata and filters.
- View original Drive links and recorded usage rights.
- Review flagged metadata and manage source approval as an administrator.
- Search approved, dated, linked documents and return an explicit unknown when evidence is insufficient or conflicting.
- Record a human review before marking a fact ready for external use. Reviews expire.
- Index new Drive material with a Google Apps Script trigger while preserving original files.

Search multiple animals with commas, such as `tigers, gaurs`. Apply migration 004 as described in DEPLOYMENT.md.

## Run locally

Use Node.js 22.12 or newer.

1. Run `npm ci`.
2. Copy `.env.example` to `.env.local` and fill in the server settings.
3. Follow [DEPLOYMENT.md](DEPLOYMENT.md) to configure Supabase authentication and database migrations.
4. Run `npm run dev` and open http://localhost:3000.
5. Sign in with an allowlisted account.

## Architecture

- `src/` contains the React interface and shared search logic. The search workspace, fact review, ingestion and setup screens are in `src/components/`.
- `server.ts` starts Express and mounts Vite middleware in development. Production serves the built `dist/` directory.
- `src/server/` contains the API routes, storage adapters and document search logic.
- `migrations/` and `supabase_schema.sql` contain database setup. `Code.gs` and `Backfill.gs` run in Google Apps Script.
- `tests/` contains isolated Node test fixtures. `data/` is local runtime storage and is excluded from Git.

## Commands

| Command | Purpose |
|---|---|
| `npm ci` | Install locked dependencies |
| `npm run dev` | Start the development launcher and open the browser |
| `npm test` | Run the test suite |
| `npm run lint` | Run TypeScript checking without emitting files |
| `npm run build` | Build the client into `dist/` |
| `npm start` | Start the server using `tsx` |

For production, set `NODE_ENV=production` and run `npm run build` before `npm start`. The server defaults to port 3000. The development launcher also accepts h, r, u, o, c and q followed by Enter for help, restart, URL, browser, clear and quit.

## Environment variables

Copy `.env.example` to `.env.local` for local use. Keep real values private.

| Variable | Purpose |
|---|---|
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_KEY` | Server key for database access |
| `SUPABASE_PUBLISHABLE_KEY` | Supabase publishable or anon key |
| `CWS_ADMIN_USER_IDS` | Comma-separated admin user UUIDs |
| `CWS_READER_USER_IDS` | Comma-separated reader user UUIDs |
| `GEMINI_API_KEY` | Optional AI ingestion key |
| `PORT` | HTTP port, defaults to 3000 |
| `NODE_ENV` | Set to `production` when serving the production build |
| `CWS_DATA_DIR` | Optional local storage directory, defaults to `data` |

The server also accepts `VITE_SUPABASE_PUBLISHABLE_KEY` as a fallback for the publishable key. `CWS_DEV_LAUNCHER` is set internally by the development launcher.

## Checks

Run `npm test`, `npm run lint` and `npm run build`. Tests use isolated fixtures. See the [Task 4 and 5 evidence log](docs/TASK-4-5-TEST-LOG.md) for the demonstration procedure and remaining limits.

## Drive indexing

Place `Code.gs` and `Backfill.gs` in the same Google Apps Script project. Enable the Drive API advanced service and set these Script Properties privately.

| Property | Value |
|---|---|
| UPLOAD_FOLDER_ID | Authorized upload folder ID |
| APPROVED_FOLDER_ID | Confirmed approved-document folder ID |
| FORM_SHEET_ID | Linked metadata response spreadsheet ID |
| SUPABASE_URL | Project URL |
| SUPABASE_KEY | Server secret or service role key |
| GEMINI_API_KEY | Optional AI tagging key |
| GEMINI_MODEL | Optional supported model ID |

Run `checkIndexerSetup` and authorize the required services. Run `watchUploadFolder` to check indexing, then configure its five-minute trigger. Use `runBackfillBatch` for existing files.

Upload a safe sample to the dropzone and submit its exact filename and metadata. Refresh the search after indexing. Confirm source approval and document date with the CWS contact before marking a document approved. Keep original files and permissions intact.

## Fact review

Open Fact Answers as an administrator. Load the document source inventory to inspect recorded approval, date and link. Confirm unclear source details with the CWS contact. After searching, check the cited source, date and link, choose a review expiry and approve the review. A changed answer or conflicting evidence requires a new search and review.

### Reading existing PDFs

PDFs require extracted text, a confirmed document date and approver, a source link, and cleared usage rights. Uploading a PDF alone does not make its contents searchable.

After deploying the updated Apps Script, enable the Drive API advanced service and set the Script Property `ENABLE_PDF_CONVERSION` to `true` if CWS authorizes temporary Google Docs conversion. Run `backfillApprovedPdfText` for existing PDFs in the approved folder. It updates extracted text for indexed documents and trashes only its temporary conversion copy. Check Executions for failures. Conversion can miss tables or scanned text.

Alternatively, use Fact Answers → Load document source inventory → Document text and rights to paste verified text from the original. Confirm the CWS approver and document date afterward. Record cleared rights only when verified. Ask a question using wording found in the report.

## Limits

Drive controls access to original files. Reader filtering uses recorded rights status and does not independently verify each user's Drive permissions. Confirm access with the folder owner when needed. The indexer supports Google Docs and plain text extraction. PDF conversion can lose formatting and requires authorization. Video frame analysis remains limited. Keyword-based fact matching can miss relevant answers and requires human verification.

Keep credentials, local indexes and confidential research out of the repository.
