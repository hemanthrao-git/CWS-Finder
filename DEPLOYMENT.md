# CWS Finder deployment

## Supabase setup

1. For a new project, run `supabase_schema.sql` in the Supabase SQL Editor. For an existing project, review the schema and back up first.
2. Run `migrations/001_search.sql` in the SQL Editor. This creates the search and metadata functions without deleting records.
   Run `migrations/002_fact_reviews.sql`, `migrations/003_reader_metadata.sql` and `migrations/004_animal_search.sql` next, in order. The last migration enables comma-separated animal searches.
3. In **Authentication → Users**, create an account for each authorized person. Set a password and confirm the email as appropriate. Copy each user's UUID.
4. Assign UUIDs to the admin and reader lists in the server environment below. Accounts absent from both lists have no access. Admin takes precedence if listed twice.

## Environment

Set these in `.env.local` for local use or in Render's Environment settings. Never commit secret values.

| Variable | Value |
|---|---|
| `SUPABASE_URL` | Project URL |
| `SUPABASE_KEY` | Server secret key or legacy service role key |
| `SUPABASE_PUBLISHABLE_KEY` | Publishable key or legacy anon key |
| `CWS_ADMIN_USER_IDS` | Comma-separated Supabase Auth user UUIDs |
| `CWS_READER_USER_IDS` | Comma-separated reader UUIDs, if needed |
| `GEMINI_API_KEY` | Optional, for AI ingestion |
| `NODE_ENV` | `production` on Render |

Readers can search and ask questions and submit reports. Admins can also ingest, review, resolve reports and remove individual index records. Bulk reset is unavailable. Removing an index record does not delete its Drive file.

Readers receive rights-cleared records only. Drive permissions still control access to original files. Confirm individual access separately.

Publish the updated Code.gs and Backfill.gs to the existing Apps Script project after review. The indexer preserves original Drive names and locations. Confirm approval and document date in the response sheet before indexing approved documents.

## Render

1. Push the updated source, including `src/server/`, `migrations/` and `tests/`, to your private GitHub repository. Exclude environment files and local data.
2. Create a Node **Web Service** connected to that repository.
3. Set the build command to `npm ci --include=dev && npm test && npm run build`.
4. Set the start command to `npm start`. The server reads Render's `PORT`.
5. Add the environment variables above privately. Deploy and sign in with an allowlisted account.
6. Verify that a reader cannot access administrative actions and that search returns the expected records.

## Local checks

Run `npm ci`, `npm test`, `npm run lint`, then `npm run dev`. Configure authentication and apply the migration first to use the connected index.

The automated tests use isolated local fixtures. They do not contact your live Supabase project or Google Drive. Verify the migration and sign-in against a staging project before production use.
