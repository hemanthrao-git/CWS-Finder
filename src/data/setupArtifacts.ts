export const STAGE_1_ARCHITECTURE = `CWS FINDER — SYSTEM ARCHITECTURE (FREE TIER STACK)

┌─────────────────────────────────────────────────────────────────────────────┐
│ 1. GOOGLE DRIVE (Source of Truth — Files Never Move or Get Overwritten)     │
│   ├── 01_Upload_Dropzone/          (Staff drop new photos, videos & docs)   │
│   ├── 02_Media_Archive/            (Organized by Programme / Year)          │
│   ├── 03_Approved_Docs/            (ONLY source allowed for Fact Answers)   │
│   ├── 04_Drafts_Unapproved/        (Excluded from Fact Answers)             │
│   └── Upload_Metadata_Form + Sheet (Photographer, Programme, Rights, Event) │
└───────────────────────────────────┬─────────────────────────────────────────┘
                                    │ Time-driven trigger (every 5 min)
                                    ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│ 2. GOOGLE APPS SCRIPT (Code.gs + Backfill.gs)                               │
│   ├─ Reads Upload Sheet by filename -> Photographer, Programme, Rights      │
│   ├─ Extracts EXIF / Video metadata via Drive Advanced Service (v3)         │
│   ├─ Renames file in-place: YYYY-MM-DD_HHMMSS_<PHOTOGRAPHER>_<SHORTID>.ext  │
│   ├─ Reverse-geocodes GPS -> Place Name via Nominatim OSM (1 req/sec cap)   │
│   ├─ Extracts 3–5 keyframes for videos; calls Gemini Free Tier Vision       │
│   ├─ Marks confidence < 0.75 as "unverified" & sets needs_review = true     │
│   └─ Upserts metadata + extracted doc text to Supabase Postgres             │
└───────────────────────────────────┬─────────────────────────────────────────┘
                                    │ HTTPS REST (Service Role Key in Script Props)
                                    ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│ 3. SUPABASE FREE POSTGRES + FULL-TEXT SEARCH (500 MB free tier)             │
│   ├─ Table: assets (with generated tsvector + GIN index)                    │
│   └─ Table: fact_reports (user-flagged wrong answers for human review)      │
└───────────────────────────────────┬─────────────────────────────────────────┘
                                    │ Search & Grounded Retrieval
                                    ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│ 4. CWS FINDER WEB APP (React + Express / Vercel Free)                       │
│   ├─ Google Sign-In / OAuth -> verifies Drive access per user via Drive API │
│   ├─ Search: AND / OR full-text + 8 filters + Usage Rights warnings         │
│   ├─ Fact Answers: Approved docs only + conflict flag + "I do not know..."  │
│   └─ Review Queue: Fix missing photographer, unverified tags, flagged facts │
└─────────────────────────────────────────────────────────────────────────────┘`;

export const STAGE_1_FOLDER_STRUCTURE = `CWS_Google_Drive_Root/
├── 01_Upload_Dropzone/           # Staff upload raw media/docs here + submit Form
├── 02_Media_Archive/             # Indexed photos & videos (renamed in place)
│   ├── WildCats_CWS/
│   ├── Wild_Seve/
│   └── Western_Ghats_Avian/
├── 03_Approved_Docs/             # ONLY folder indexed with doc_approved = true
│   ├── Population_Reports/       # Versioned PDFs / Google Docs (v1.0, v2.0)
│   └── Policy_Briefs/            # Restricted folders inherit Drive ACLs
├── 04_Drafts_Unapproved/         # Rough drafts (doc_approved = false, never cited)
└── CWS_Upload_Form_Responses     # Google Sheet linked to Staff Upload Form`;

import schemaSql from '../../supabase_schema.sql?raw';
import watcherCode from '../../Code.gs?raw';
import backfillCode from '../../Backfill.gs?raw';

export const STAGE_1_SUPABASE_SQL = schemaSql;
export const STAGE_2_APPS_SCRIPT_CODE = watcherCode;
export const STAGE_2_BACKFILL_CODE = backfillCode;

export const STAGE_6_TEST_PLAN = [
  {
    id: 'test-no-answer',
    title: '1. Question with no approved answer',
    expected: 'Replies verbatim: "I do not know. No approved source found." Even if an unapproved draft mentions 42 wolves, drafts are ignored.',
  },
  {
    id: 'test-outdated-version',
    title: '2. Outdated document version',
    expected: 'Surfaces latest approved v2.0 (11.4 tigers/100 sq km) first and shows earlier v1.0 (9.2) clearly flagged.',
  },
  {
    id: 'test-no-access',
    title: '3. File the user cannot access',
    expected: 'Switch role to External Intern -> restricted BRT photo & confidential corridor doc are hidden from Search and Fact Answers.',
  },
  {
    id: 'test-no-exif',
    title: '4. Photo with no EXIF date',
    expected: 'Falls back to upload_date, sets date_source = "upload_date", and flags needs_review = true.',
  },
  {
    id: 'test-unknown-rights',
    title: '5. Photo with unknown usage rights',
    expected: 'Shows red "Unknown Rights — Review Required" warning on search card and lists file in Review Queue.',
  },
  {
    id: 'test-duplicate',
    title: '6. Duplicate upload',
    expected: 'Rejects or skips re-indexing when file_hash or drive_file_id already exists in index.',
  },
  {
    id: 'test-conflicting-stats',
    title: '7. Conflicting stats across approved docs',
    expected: 'Displays both v2.0 (11.4) and v1.0 (9.2) with document dates, flags conflict banner, and prefers latest approved.',
  },
];

export const STAGE_7_DEPLOYMENT_AND_README = `# Deployment Steps (100% Free Tiers)

1. Supabase (Free: 500 MB DB, unlimited API requests)
   - Create project -> open SQL Editor -> run supabase_schema.sql.
   - Copy Project URL and Service Role Key into Apps Script Properties.

2. Google Drive & Apps Script (Free Google Workspace / Gmail quotas)
   - Create the 4 folders (01_Upload_Dropzone, 02_Media_Archive, 03_Approved_Docs, 04_Drafts_Unapproved).
   - Link a Google Form (Photographer, Programme, Event, Location, Usage Rights, Approved By) to a Sheet.
   - Open script.google.com -> paste Code.gs and Backfill.gs -> enable Drive API v3 Advanced Service.
   - Set UPLOAD_FOLDER_ID to 1VirjU0OGn8ebObjAw4bjYuMoARHNg6Im.
   - Set APPROVED_FOLDER_ID to 1tCgKdJcRJ06ZMlyJ_O-2rekCoFaqqJ8d.
   - Set FORM_SHEET_ID to 1IKJoAK5ukoSnEYHYKqdkDLU4TqNppEhctdAR-nC58_c and confirm it is the linked response spreadsheet.
   - Set SUPABASE_URL to https://iptkxcyqupcfoqtynvrd.supabase.co.
   - Set SUPABASE_KEY and GEMINI_API_KEY privately in Script Properties.
   - Run checkIndexerSetup before watchUploadFolder.
   - Add a Time-Driven Trigger: watchUploadFolder every 5 minutes.
   - Run runBackfillBatch() once to index existing files safely in 4.5-minute resumable batches.

3. Web Frontend & API (Vercel Free / AI Studio Cloud Run)
   - Set GEMINI_API_KEY (and optional SUPABASE_URL / SUPABASE_ANON_KEY) in environment variables.
   - Enable Google OAuth Sign-In so every search verifies file access via Drive API before display.

--------------------------------------------------------------------------------

# Staff README: How to Add New Material in 3 Simple Steps

Step 1: Drop your photo, video, or document into the "01_Upload_Dropzone" folder in Google Drive.
        (Only place final, science-cleared PDFs/Docs into "03_Approved_Docs".)

Step 2: Fill out the 30-second "CWS Upload Metadata Form" with the exact original filename,
        photographer name, programme, event, and usage rights.

Step 3: Wait up to 5 minutes. CWS Finder will automatically rename your file to
        YYYY-MM-DD_HHMMSS_PHOTOGRAPHER_ID.ext, extract GPS & species tags, and make it searchable.
        If any details were missing, check the "Review Queue" tab to approve them.`;
