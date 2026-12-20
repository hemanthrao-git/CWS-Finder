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
    expected: 'Conflicting approved statements return an unknown response until a reviewer confirms the current evidence.',
  },
  {
    id: 'test-no-access',
    title: '3. File the user cannot access',
    expected: 'Reader role cannot retrieve restricted or unknown-rights records. Verify Drive access separately.',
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
    expected: 'Conflicting approved statements return an unknown response until a reviewer confirms the current evidence.',
  },
];

