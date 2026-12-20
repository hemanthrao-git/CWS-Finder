# Task 4 and 5 evidence and demonstration

## Source inventory

The live index checked during the earlier review contained 7 photos, 2 videos and no documents. This is a point-in-time observation. CWS approval of real documents remains unconfirmed.

| Source | Approval | Date | Original |
|---|---|---|---|
| Demo survey summary | Synthetic approved fixture only | 2025-01-15 | [survey](../public/samples/fact-demo/survey.txt) |
| Demo draft | Unapproved synthetic fixture | 2025-01-16 | [draft](../public/samples/fact-demo/draft.txt) |

For actual documents, open Fact Answers as admin and select Load document source inventory. It lists recorded approval, date, link and text availability. Confirm unclear approvals and original links with the CWS mentor before indexing as approved. A folder location alone is insufficient evidence of approval. Keep restricted material private.

## Test record

Run npm test for isolated fixtures. The Task 4 and 5 checks are in tests/task45.test.ts and tests/facts.test.ts. No test changes Drive permissions or writes to live Supabase.

| Query or case | Expected | Actual in local automated run | Fix or remaining limit |
|---|---|---|---|
| How many camera stations in Bandipur survey? | 12 with source, date and link | Supported fixture returned 12 with citation | Exact keyword matching has limited recall |
| How many elephants live in Bandipur? | Unknown | Unknown | No matching approved source |
| Draft only, missing date or link, invalid date | Unknown | Unknown | Evidence validation enforced |
| Conflicting 12 and 14 station statements | Unknown | Unknown | Require human reconciliation |
| Negative or uncertain statement, missing count | Unknown | Unknown | Reject uncertain matching evidence |
| Image search for Tiger | Cleared image and original link | One cleared fixture returned with link | Live Drive access requires separate verification |
| Restricted and unknown rights | Hidden from reader | Both excluded in simulated reader search | Admin can inspect records; Drive enforces its own file access |
| Duplicate item | Reject duplicate | HTTP 409 | Deduplication checked in isolated ingestion |
| Admin review with source, date and link checked | Ready only after review | Approved review enabled readiness | Review expires on chosen date |
| Missing checks, expired review date, changed evidence | Reject | HTTP 400 or 409 | Search again and review current evidence |
| Reader attempts review | Deny | HTTP 403 | Admin only |
| Rejected review or conflicting evidence | Not ready | Not ready | Review again after correction |
| Synthetic approved review | Never externally ready | External readiness false | Demo stays separate from live sources |

The earlier live check verified login for both roles, anonymous access rejection, a synthetic sourced answer and an unknown response. The live index had no documents at that time. The new changes have not been deployed or verified against live Supabase or Drive.

## Demonstrate adding material

1. Obtain permission for a safe sample and confirm the intended audience and usage rights with the CWS contact.
2. Upload a new copy to the dropzone and submit the metadata form with the exact filename. Leave existing originals in place.
3. Run watchUploadFolder or wait for its trigger. Inspect the Apps Script execution for the indexed file ID.
4. Refresh Index, search by the original filename and inspect the link and rights. Confirm the original location in Drive using an authorized account.
5. For an approved document, obtain explicit CWS approval, record its date and original link, and ensure text is extracted. Check the source inventory and ask a supported question.
6. An admin checks the cited source, date, current relevance and original link, chooses a review expiry and approves. An unsupported or expired case remains unavailable for external use. Record the reviewer and outcome shown in the interface.

The updated indexer preserves original Drive names and locations. Its generated name is an index display name. Google Docs and plain text extraction are supported. PDF extraction and per-user Drive ACL verification remain limited. Reader filtering uses recorded rights; it does not establish individual Drive access. Confirm access with the folder owner when uncertain.

## Remaining live evidence

Record the actual sample identifiers, approved document date and link, reviewer, upload time, search result, rights and access outcome after the authorized demonstration. Record failures and any fixes here. Do not include confidential content or change permissions for testing.
