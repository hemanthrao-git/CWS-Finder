import { useState } from 'react';
import { AlertTriangle, CheckCircle2, ExternalLink, Flag, ShieldCheck } from 'lucide-react';
import type { FactAnswerResponse } from '../types.ts';

interface FactAnswersViewProps {
  isAdmin: boolean;
  onReportSubmitted: () => void;
}

export function FactAnswersView({ isAdmin, onReportSubmitted }: FactAnswersViewProps) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<FactAnswerResponse | null>(null);
  const [searchedQuestion, setSearchedQuestion] = useState('');
  const [checks, setChecks] = useState({ source: false, date: false, link: false });
  const [validUntil, setValidUntil] = useState('');
  const [reviewMessage, setReviewMessage] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const [inventory, setInventory] = useState<{ id: string; name: string; approved: boolean; date: string | null; link: string | null; has_text?: boolean; approved_by?: string | null; rights_status: string }[] | null>(null);
  const [inventoryError, setInventoryError] = useState('');

  const [showReportForm, setShowReportForm] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportSent, setReportSent] = useState(false);

  async function askQuestion(qText?: string) {
    const targetQ = (qText ?? question).trim();
    if (!targetQ) return;
    if (qText !== undefined) setQuestion(qText);

    setLoading(true);
    setSearchedQuestion(targetQ);
    setChecks({ source: false, date: false, link: false });
    setReviewMessage('');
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
        body: JSON.stringify({ question: targetQ }),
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

  async function reviewFact(decision: 'approved' | 'rejected') {
    if (!result?.fingerprint) return;
    setReviewBusy(true);
    setReviewMessage('');
    try {
      const response = await fetch('/api/facts/review', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: searchedQuestion, fingerprint: result.fingerprint,
          decision, checks, valid_until: validUntil }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Review could not be saved.');
      setResult({ ...result, review: data.review, external_ready: data.external_ready });
      setChecks({ source: false, date: false, link: false });
      setReviewMessage('Review saved.');
    } catch (e) { setReviewMessage(e instanceof Error ? e.message : 'Review failed.'); }
    finally { setReviewBusy(false); }
  }

  async function loadInventory() {
    try {
      const response = await fetch('/api/facts/inventory');
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Inventory unavailable.');
      setInventory(data.documents);
      setInventoryError('');
    } catch (e) { setInventoryError(e instanceof Error ? e.message : 'Inventory unavailable.'); }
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
      {isAdmin && <section className="bg-white border rounded-lg p-4 space-y-3">
        <button type="button" onClick={loadInventory} className="font-semibold text-teal-800">Load document source inventory</button>
        {inventoryError && <p role="alert">{inventoryError}</p>}
        {inventory && (inventory.length ? inventory.map(doc => <div key={doc.name + doc.link} className="text-sm border-t pt-2">
          <strong>{doc.name}</strong> · {doc.approved ? 'Approved' : 'Unapproved'} · Date {doc.date || 'unconfirmed'} · {doc.has_text ? 'Text available' : 'No extracted text'} · Rights {doc.rights_status}
          {doc.link && /^https:\/\//i.test(doc.link) ? <a className="text-teal-800 underline ml-2" href={doc.link} target="_blank" rel="noreferrer">Original</a> : <span> · Link unconfirmed</span>}
          {(!doc.approved || !doc.approved_by || !doc.date) && doc.has_text && doc.link &&
            <SourceConfirmation id={doc.id} date={doc.date || ''} onSaved={loadInventory} />}
          {doc.approved && <SourceRevocation id={doc.id} onSaved={loadInventory} />}
          <DocumentMetadata id={doc.id} hasText={Boolean(doc.has_text)} onSaved={loadInventory} />
        </div>) : <p className="text-sm">No documents indexed. Confirm approved samples with your CWS contact.</p>)}
      </section>}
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
              <section className="space-y-3 border-t border-slate-200 pt-4">
                <h2 className="font-semibold text-sm">External use review</h2>
                <p className="text-sm" role="status">
                  {result.external_ready ? 'Ready for external use until ' + result.review?.valid_until :
                    'Not ready for external use. Human review is required.'}
                </p>
                {result.review && <p className="text-xs">Decision {result.review.decision} · Reviewer {result.review.reviewer_id} · {result.review.reviewed_at}</p>}
                {isAdmin && <>
                  {(['source', 'date', 'link'] as const).map(field => <label key={field} className="flex gap-2 text-sm">
                    <input type="checkbox" checked={checks[field]} onChange={e => setChecks(c => ({ ...c, [field]: e.target.checked }))} />
                    I checked the {field === 'date' ? 'document date and current relevance' : field === 'link' ? 'original link and access' : 'source and its support for this fact'}.
                  </label>)}
                  <label className="block text-sm">Review valid until
                    <input type="date" value={validUntil} onChange={e => setValidUntil(e.target.value)} className="block border rounded p-2" />
                  </label>
                  <div className="flex gap-3">
                    <button type="button" disabled={reviewBusy || !Object.values(checks).every(Boolean) || !validUntil}
                      onClick={() => reviewFact('approved')} className="bg-teal-700 text-white rounded px-3 py-2 disabled:opacity-50">Approve review</button>
                    <button type="button" disabled={reviewBusy} onClick={() => reviewFact('rejected')}
                      className="border rounded px-3 py-2">Reject review</button>
                  </div>
                </>}
                {reviewMessage && <p role="status" className="text-sm">{reviewMessage}</p>}
              </section>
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

function SourceConfirmation({ id, date, onSaved }: { id: string; date: string; onSaved: () => void }) {
  const [documentDate, setDocumentDate] = useState(date);
  const [approver, setApprover] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [message, setMessage] = useState('');
  async function save() {
    try {
      const response = await fetch('/api/facts/sources/' + encodeURIComponent(id) + '/confirm', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: documentDate, approved_by: approver, confirmed }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Confirmation failed.');
      onSaved();
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Confirmation failed.'); }
  }
  return <details className="mt-2 space-y-2">
    <summary className="cursor-pointer text-teal-800">Confirm CWS source approval</summary>
    <label className="block">Document date <input type="date" value={documentDate} onChange={e => setDocumentDate(e.target.value)} className="border rounded p-1" /></label>
    <label className="block">CWS approver <input value={approver} onChange={e => setApprover(e.target.value)} className="border rounded p-1" /></label>
    <label className="block"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} /> CWS confirmed approval and original link.</label>
    <button type="button" disabled={!confirmed || !approver.trim() || !documentDate} onClick={save} className="border rounded px-2 py-1 disabled:opacity-50">Save confirmation</button>
    {message && <p role="alert">{message}</p>}
  </details>;
}

function SourceRevocation({ id, onSaved }: { id: string; onSaved: () => void }) {
  const [message, setMessage] = useState('');
  async function revoke() {
    if (!window.confirm('Remove this document from approved fact sources?')) return;
    try {
      const response = await fetch('/api/facts/sources/' + encodeURIComponent(id) + '/revoke', { method: 'POST' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Revocation failed.');
      onSaved();
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Revocation failed.'); }
  }
  return <div><button type="button" onClick={revoke} className="text-red-700 underline">Revoke source approval</button>
    {message && <p role="alert">{message}</p>}</div>;
}

function DocumentMetadata({ id, hasText, onSaved }: { id: string; hasText: boolean; onSaved: () => void }) {
  const [text, setText] = useState('');
  const [rights, setRights] = useState('unknown');
  const [confirmed, setConfirmed] = useState(false);
  const [message, setMessage] = useState('');
  async function save(payload: object) {
    try {
      const response = await fetch('/api/facts/sources/' + encodeURIComponent(id) + '/metadata', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Update failed.');
      onSaved();
      setText(''); setConfirmed(false); setMessage('Saved.');
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Update failed.'); }
  }
  return <details className="mt-2 space-y-2">
    <summary className="cursor-pointer text-teal-800">Document text and rights</summary>
    {!hasText && <>
      <label className="block">Verified text copied from the original PDF
        <textarea value={text} onChange={e => setText(e.target.value)} rows={4} className="block w-full border rounded p-2" />
      </label>
      <button disabled={!text.trim()} onClick={() => save({ text })} className="border rounded px-2 py-1 disabled:opacity-50">Save text for review</button>
    </>}
    <label className="block">Recorded usage rights
      <select value={rights} onChange={e => { setRights(e.target.value); setConfirmed(false); }} className="border rounded p-1">
        <option value="unknown">Unknown</option><option value="cleared">Cleared</option><option value="restricted">Restricted</option>
      </select>
    </label>
    <label className="block"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} /> I verified these usage rights.</label>
    <button disabled={!confirmed} onClick={() => save({ rights_status: rights, rights_confirmed: true })}
      className="border rounded px-2 py-1 disabled:opacity-50">Save rights</button>
    {message && <p role="status">{message}</p>}
  </details>;
}
