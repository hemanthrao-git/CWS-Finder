import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import {
  STAGE_1_ARCHITECTURE,
  STAGE_1_FOLDER_STRUCTURE,
  STAGE_1_SUPABASE_SQL,
  STAGE_2_APPS_SCRIPT_CODE,
  STAGE_2_BACKFILL_CODE,
  STAGE_7_DEPLOYMENT_AND_README,
} from '../data/setupArtifacts.ts';

interface CodeBlockCardProps {
  title: string;
  subtitle: string;
  code: string;
}

function CodeBlockCard({ title, subtitle, code }: CodeBlockCardProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
          <p className="text-xs text-slate-600">{subtitle}</p>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-300 bg-white rounded-md hover:bg-slate-100 text-slate-800 cursor-pointer shrink-0 whitespace-nowrap"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="p-4 text-xs font-mono text-slate-800 overflow-x-auto leading-relaxed bg-white">
        {code}
      </pre>
    </div>
  );
}

export function SetupScriptsView() {
  return (
    <div className="max-w-5xl mx-auto px-6 py-8 space-y-6">
      <div className="space-y-1">
        <h1 className="text-xl font-bold text-slate-900">
          Production Setup, Scripts & Deployment Guide (Stages 1–7)
        </h1>
        <p className="text-sm text-slate-600">
          Copyable Google Apps Script, Supabase Postgres schema, Drive folder layout, quota safeguards, and 3-step staff guide—100% free-tier compatible.
        </p>
      </div>

      <CodeBlockCard
        title="Stage 1A — System Architecture Diagram"
        subtitle="End-to-end free-tier flow from Google Drive to Supabase and CWS Finder"
        code={STAGE_1_ARCHITECTURE}
      />

      <CodeBlockCard
        title="Stage 1B — Google Drive Folder Structure"
        subtitle="Files stay in Drive; only 03_Approved_Docs feeds Fact Answers"
        code={STAGE_1_FOLDER_STRUCTURE}
      />

      <CodeBlockCard
        title="Stage 1C — Supabase Postgres SQL Schema (supabase_schema.sql)"
        subtitle="Includes weighted tsvector full-text search index, GIN index, and fact_reports table"
        code={STAGE_1_SUPABASE_SQL}
      />

      <CodeBlockCard
        title="Stage 2A — Google Apps Script Watcher (Code.gs)"
        subtitle="5-minute trigger, in-place renaming, EXIF/GPS extraction, Nominatim 1 req/s throttle, and Gemini tagging"
        code={STAGE_2_APPS_SCRIPT_CODE}
      />

      <CodeBlockCard
        title="Stage 2B — Resumable Backfill Script (Backfill.gs)"
        subtitle="Processes existing Drive folders in 4.5-minute batches with ScriptProperties continuation cursor"
        code={STAGE_2_BACKFILL_CODE}
      />

      <CodeBlockCard
        title="Stage 7 — Deployment Steps & 3-Step Non-Technical Staff README"
        subtitle="Free-tier setup sequence and simple onboarding instructions for CWS staff"
        code={STAGE_7_DEPLOYMENT_AND_README}
      />
    </div>
  );
}
