import { useState } from 'react';
import { AlertTriangle, CheckCircle2, ExternalLink, Flag, ShieldCheck } from 'lucide-react';
import type { FactAnswerResponse } from '../types.ts';

interface FactAnswersViewProps {
  onReportSubmitted: () => void;
}

export function FactAnswersView({ onReportSubmitted }: FactAnswersViewProps) {
  const [question, setQuestion] = useState('');
  const [demo, setDemo] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<FactAnswerResponse | null>(null);

  const [showReportForm, setShowReportForm] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportSent, setReportSent] = useState(false);

  async function askQuestion(qText?: string) {
    const targetQ = (qText ?? question).trim();
    if (!targetQ) return;
    if (qText !== undefined) setQuestion(qText);

    setLoading(true);
    setError('');
    setResult(null);
    setShowReportForm(false);
    setReportSent(false);

    try {
      const res = await fetch('/api/facts/ask', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ question: targetQ, demo }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to verify fact');
      setResult(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to reach fact verification service');
    } finally {
      setLoading(false);
    }
  }

  async function submitReport() {
    if (!result || !reportReason.trim()) return;
    try {
      const res = await fetch('/api/reports', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          query: question,
          answer: result.answer,
          source_names: result.citations.map((c) => c.source_name),
          reason: reportReason.trim(),
        }),
      });
      if (!res.ok) throw new Error('Failed to log report');
      setReportSent(true);
      setShowReportForm(false);
      setReportReason('');
      onReportSubmitted();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not save report');
    }
  }

  return (
    <div className="max-w-4xl mx-auto px-6 py-8 space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-teal-800 text-xs font-semibold">
            <ShieldCheck className="w-4 h-4" />
            <span>Approved Documents Only · Zero Unverified Extrapolation</span>
          </div>
          <h1 className="text-xl font-bold text-slate-900">Verified Research Fact Answers</h1>
          <p className="text-sm text-slate-600">
            Searches exclusively across Google Drive documents marked <span className="font-mono text-slate-800">doc_approved = true</span> (from <span className="font-mono text-slate-800">03_Approved_Docs</span>). Unapproved drafts are ignored.
          </p>
        </div>

        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={demo} onChange={e => { setDemo(e.target.checked); setResult(null); }} />
          Use synthetic demo sources (not CWS research)
        </label>
        {demo && <p className="text-sm text-teal-700">Try “How many camera stations are in the demo Bandipur survey?”</p>}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            askQuestion();
          }}
          className="flex flex-col sm:flex-row gap-3"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask a quantitative or factual question based on your approved documents..."
            className="flex-1 px-4 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-md text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-700"
          />
          <button
            type="submit"
            disabled={loading || !question.trim()}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            {loading ? 'Verifying...' : 'Check Approved Docs'}
          </button>
        </form>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-sm text-red-800">
          {error}
        </div>
      )}

      {result && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          {!result.known ? (
            <div className="space-y-2">
              <p className="text-base font-bold text-slate-900 font-mono">
                {result.answer}
              </p>
              <p className="text-xs text-slate-600">
                Searched {result.searched_approved_count} approved document(s). Unapproved drafts and media files are never used for factual answers.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 className="w-4 h-4" />
                    Verified from Approved Drive Sources
                  </div>
                  <p className="text-base font-medium text-slate-900 leading-relaxed">
                    {result.answer}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setShowReportForm((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 border border-red-200 bg-red-50 rounded-md hover:bg-red-100 shrink-0 cursor-pointer whitespace-nowrap"
                >
                  <Flag className="w-3.5 h-3.5" />
                  Report wrong answer
                </button>
              </div>

              {result.conflict?.has_conflict && (
                <div className="bg-amber-50 border border-amber-200 rounded-md p-4 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Document Version Conflict Detected (Latest Approved Prioritized)</span>
                  </div>
                  <p className="text-xs text-amber-900">{result.conflict.summary}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    {result.conflict.versions.map((v, i) => (
                      <div key={`${v.source_name}-${i}`} className="bg-white border border-amber-200 rounded p-2.5 text-xs">
                        <div className="font-semibold text-slate-900">{v.source_name}</div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {v.doc_version} · {v.doc_date}
                        </div>
                        <div className="text-slate-700 mt-1">{v.claim}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2 pt-2 border-t border-slate-200">
                <h2 className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                  Mandatory Source Citations ({result.citations.length})
                </h2>
                <div className="space-y-2">
                  {result.citations.map((cit) => (
                    <div
                      key={cit.asset_id}
                      className="border border-slate-200 rounded-md p-3.5 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 text-xs">
                        <div className="font-semibold text-slate-900">{cit.source_name}</div>
                        <div className="text-slate-600 font-mono">
                          Version: {cit.doc_version} · Document Date: {cit.doc_date} · Approved by: {cit.approved_by}
                        </div>
                      </div>
                      <a
                        href={cit.drive_link}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-800 hover:text-teal-950 shrink-0 whitespace-nowrap"
                      >
                        Open Source in Drive
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {showReportForm && (
            <div className="border-t border-slate-200 pt-4 space-y-3">
              <label htmlFor="report-reason" className="block text-xs font-semibold text-slate-900">
                Flag this answer for human review (logs query, answer, and cited sources):
              </label>
              <textarea
                id="report-reason"
                rows={2}
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                placeholder="Describe what is inaccurate or outdated..."
                className="w-full border border-slate-300 rounded-md p-2.5 text-xs bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-600"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowReportForm(false)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={submitReport}
                  disabled={!reportReason.trim()}
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-red-700 rounded-md hover:bg-red-800 disabled:opacity-50 cursor-pointer"
                >
                  Submit to Review Queue
                </button>
              </div>
            </div>
          )}

          {reportSent && (
            <p className="text-xs font-semibold text-emerald-700">
              Report logged to the Review Queue with the query, answer, and source citations.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
