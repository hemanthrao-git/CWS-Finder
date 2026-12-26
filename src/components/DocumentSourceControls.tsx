import { useState } from 'react';

export function SourceConfirmation({ id, date, onSaved }: { id: string; date: string; onSaved: () => void }) {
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

export function SourceRevocation({ id, onSaved }: { id: string; onSaved: () => void }) {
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

export function DocumentMetadata({ id, hasText, onSaved }: { id: string; hasText: boolean; onSaved: () => void }) {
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
