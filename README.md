# CWS Finder

A wildlife media and research-document search prototype for the Centre for Wildlife Studies. The application indexes Drive metadata in Supabase, supports filtered search and provides sourced fact lookup with a human review step.

## Features

- Search photos, videos and documents by metadata and filters.
- View original Drive links and recorded usage rights.
- Review flagged metadata and manage source approval as an administrator.
- Search approved, dated, linked documents and return an explicit unknown when evidence is insufficient or conflicting.
- Record a human review before marking a fact ready for external use. Reviews expire and synthetic examples never qualify for external use.
- Index new Drive material with a Google Apps Script trigger while preserving original files.

## Run locally

Use Node.js 22.12 or newer.

1. Run `npm ci`.
2. Copy `.env.example` to `.env.local` and fill in the server settings.
3. Follow [DEPLOYMENT.md](DEPLOYMENT.md) to configure Supabase authentication and database migrations.
4. Run `npm run dev` and open http://localhost:3000.
5. Sign in with an allowlisted account.

## Checks

```sh
npm test
npm run lint
npm run build
```

Tests use isolated synthetic fixtures. See the [Task 4 and 5 evidence log](docs/TASK-4-5-TEST-LOG.md) for results, remaining limits and the demonstration procedure.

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

Synthetic demo sources are available through the demo option. They are not CWS research.

## Limits

Drive controls access to original files. Reader filtering uses recorded rights status and does not independently verify each user's Drive permissions. Confirm access with the folder owner when needed. The indexer supports Google Docs and plain text extraction. PDF extraction and video frame analysis remain limited. Keyword-based fact matching can miss relevant answers and requires human verification.

Keep credentials, local indexes and confidential research out of the repository.
