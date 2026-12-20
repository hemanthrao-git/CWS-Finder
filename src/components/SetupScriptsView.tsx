import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { STAGE_1_SUPABASE_SQL, STAGE_2_APPS_SCRIPT_CODE, STAGE_2_BACKFILL_CODE } from '../data/setupArtifacts.ts';
import searchMigration from '../../migrations/001_search.sql?raw';
import reviewMigration from '../../migrations/002_fact_reviews.sql?raw';
import readerMigration from '../../migrations/003_reader_metadata.sql?raw';
import deploymentGuide from '../../DEPLOYMENT.md?raw';

function ScriptCard({ title, description, code }: { title: string; description: string; code: string }) {
  const [status, setStatus] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setStatus('Copied');
    } catch {
      setStatus('Copy unavailable. Select the text below to copy it.');
    }
  }
  return <details className="bg-white border border-slate-200 rounded-lg overflow-hidden">
    <summary className="cursor-pointer px-4 py-3 bg-slate-50">
      <span className="font-semibold text-teal-800">{title}</span>
      <span className="block text-sm text-slate-600">{description}</span>
    </summary>
    <div className="p-4 space-y-3">
      <button type="button" onClick={copy} className="inline-flex items-center gap-2 border rounded px-3 py-1.5 text-sm font-semibold text-teal-800">
        {status === 'Copied' ? <Check size={15} /> : <Copy size={15} />} Copy text
      </button>
      {status && <p role="status" className="text-xs text-slate-600">{status}</p>}
      <pre className="max-h-96 overflow-auto bg-slate-50 border rounded p-3 text-xs font-mono">{code}</pre>
    </div>
  </details>;
}

export function SetupScriptsView() {
  return <div className="max-w-5xl mx-auto px-6 py-8 space-y-6">
    <div className="space-y-2">
      <p className="text-xs font-semibold tracking-wide text-teal-800">CWS ADMINISTRATION</p>
      <h1 className="text-2xl font-bold text-teal-800">Setup &amp; Scripts</h1>
      <p className="text-sm text-slate-600">Manage the setup references for Supabase, Google Drive indexing and deployment.</p>
    </div>
    <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
      <h2 className="text-lg font-bold text-teal-800">Setup checklist</h2>
      <ol className="list-decimal pl-5 space-y-2 text-sm">
        <li>For a new Supabase project, review and run the base schema. For an existing project, back up and review changes first.</li>
        <li>Run migrations 001, 002 and 003 in order in the Supabase SQL Editor.</li>
        <li>Create users in Supabase Authentication and add their UUIDs to the server's admin or reader allowlist.</li>
        <li>Configure the Drive API and script properties in Google Apps Script. Run the setup check and configure the indexing trigger.</li>
        <li>For existing approved PDFs, confirm CWS permits temporary Google Docs conversion. Set <code>ENABLE_PDF_CONVERSION</code> to <code>true</code> in Script Properties, then run <code>backfillApprovedPdfText</code> and check Executions.</li>
        <li>In Fact Answers, load the document source inventory. Verify extracted text, the actual document date, CWS approver, original link and usage rights.</li>
        <li>Set server environment variables privately, then verify sign-in and search.</li>
      </ol>
      <p className="text-xs text-slate-600">Keep secret keys in server environment settings or Apps Script properties. Never paste them into shared code.</p>
    </section>
    <section className="space-y-3">
      <h2 className="text-lg font-bold text-teal-800">Database</h2>
      <ScriptCard title="Base schema — supabase_schema.sql" description="Tables, search trigger and indexes for a new project." code={STAGE_1_SUPABASE_SQL} />
      <ScriptCard title="Search migration — 001_search.sql" description="PostgreSQL search, pagination and index metadata functions." code={searchMigration} />
      <ScriptCard title="Fact reviews — 002_fact_reviews.sql" description="Stores human review decisions and expiry dates." code={reviewMigration} />
      <ScriptCard title="Reader metadata — 003_reader_metadata.sql" description="Limits reader facets to rights-cleared records." code={readerMigration} />
    </section>
    <section className="space-y-3">
      <h2 className="text-lg font-bold text-teal-800">Google Apps Script</h2>
      <ScriptCard title="Code.gs — Drive indexer" description="Upload watcher and metadata indexing." code={STAGE_2_APPS_SCRIPT_CODE} />
      <ScriptCard title="Backfill.gs — Existing files" description="Resumable indexing and backfillApprovedPdfText for existing approved PDFs." code={STAGE_2_BACKFILL_CODE} />
    </section>
    <section className="space-y-3">
      <h2 className="text-lg font-bold text-teal-800">Deployment</h2>
      <ScriptCard title="Deployment guide" description="Authentication, environment variables and Render setup." code={deploymentGuide} />
    </section>
  </div>;
}
