import type { Express } from 'express';
import { createHash, randomUUID } from 'node:crypto';
import type { FactAnswerResponse, FactReview } from '../types.ts';
import { ensureLocalStore, getSupabaseConfig, saveLocalStore, supabaseFetch, loadStore } from './store.ts';
import { requireAdmin } from './auth.ts';
import { searchFacts, validDocumentDate, type FactSource } from '../factSearch.ts';

function fingerprint(question: string, result: FactAnswerResponse, demo: boolean) {
  return createHash('sha256').update(JSON.stringify([
    question.trim(), result.answer, result.citations, demo,
  ])).digest('hex');
}

async function reviewsFor(hash: string): Promise<FactReview[]> {
  if (getSupabaseConfig()) {
    const response = await supabaseFetch('fact_reviews?fingerprint=eq.' + hash + '&select=*&order=reviewed_at.desc,id.desc&limit=1');
    if (!response.ok) throw new Error('Fact review storage unavailable. Apply migration 002_fact_reviews.sql.');
    return await response.json() as FactReview[];
  }
  return (ensureLocalStore().fact_reviews || []).filter(r => r.fingerprint === hash).slice(-1);
}

async function saveReview(review: FactReview) {
  if (getSupabaseConfig()) {
    const response = await supabaseFetch('fact_reviews', { method: 'POST', body: JSON.stringify({ id: randomUUID(), ...review }) });
    if (!response.ok) throw new Error('Fact review could not be saved. Check migration 002_fact_reviews.sql.');
  } else {
    const store = ensureLocalStore();
    (store.fact_reviews ||= []).push(review);
    saveLocalStore(store);
  }
}

export function isReviewReady(review: FactReview | undefined, demo: boolean, today = new Date().toISOString().slice(0, 10)) {
  return Boolean(review && review.decision === 'approved' && !demo && !review.demo &&
    validDocumentDate(review.valid_until) && review.valid_until >= today);
}

export function registerFacts(app: Express) {
  async function answerFor(question: string, demo: boolean) {

    const { store } = await loadStore();
    const sources: FactSource[] = store.assets.filter(a => a.type === 'document' && a.rights_status === 'cleared').map(a => ({
      id: a.id, name: a.original_name, approved: a.doc_approved === true && Boolean(a.approved_by?.trim()),
      date: a.doc_date, link: a.drive_link, text: a.extracted_text, approvedBy: a.approved_by,
    }));
    return searchFacts(question, sources);
  }
  app.post('/api/facts/ask', async (req, res) => {
    try {
      const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
      if (!question || question.length > 1000) return res.status(400).json({ error: 'Enter a question of at most 1000 characters.' });
      const demo = false;
      const result = await answerFor(question, demo);
      if (!result.known) return res.json({ ...result, external_ready: false });
      const hash = fingerprint(question, result, demo);
      const [review] = await reviewsFor(hash);
      return res.json({ ...result, fingerprint: hash, review, external_ready: isReviewReady(review, demo) });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'Fact search failed.' });
    }
  });

  app.post('/api/facts/review', requireAdmin, async (req, res) => {
    try {
      const { question, fingerprint: expected, decision, valid_until, checks } = req.body || {};
      const demo = false;
      if (typeof question !== 'string' || !question.trim() || question.length > 1000 ||
        !['approved', 'rejected'].includes(decision) || typeof expected !== 'string') {
        return res.status(400).json({ error: 'A question, evidence fingerprint and decision are required.' });
      }
      const result = await answerFor(question, demo);
      if (!result.known || result.citations.length !== 1 || fingerprint(question, result, demo) !== expected) {
        return res.status(409).json({ error: 'Evidence is unavailable or changed. Search again before reviewing.' });
      }
      const today = new Date().toISOString().slice(0, 10);
      if (decision === 'approved' && (checks?.source !== true || checks?.date !== true || checks?.link !== true ||
        !validDocumentDate(valid_until) || valid_until < today || result.citations[0].doc_date > today)) {
        return res.status(400).json({ error: 'Confirm source, date and link, and enter a valid review expiry.' });
      }
      const review: FactReview = {
        fingerprint: expected, question: question.trim(), answer: result.answer, citation: result.citations[0],
        decision, reviewer_id: req.identity!.id, reviewed_at: new Date().toISOString(),
        valid_until: decision === 'approved' ? valid_until : today, demo,
      };
      await saveReview(review);
      return res.json({ review, external_ready: isReviewReady(review, demo) });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'Review failed.' });
    }
  });

  app.get('/api/facts/inventory', requireAdmin, async (_req, res) => {
    try {
      const { store } = await loadStore();
      return res.json({ documents: store.assets.filter(a => a.type === 'document').map(a => ({
        id: a.id, name: a.original_name, approved: a.doc_approved, date: a.doc_date || null,
        link: a.drive_link || null, approved_by: a.approved_by || null,
        has_text: Boolean(a.extracted_text), rights_status: a.rights_status,
      })) });
    } catch { return res.status(503).json({ error: 'Inventory unavailable.' }); }
  });

  app.post('/api/facts/sources/:id/confirm', requireAdmin, async (req, res) => {
    try {
      const { date, approved_by, confirmed } = req.body || {};
      if (confirmed !== true || typeof approved_by !== 'string' || !approved_by.trim() ||
        !validDocumentDate(date) || date > new Date().toISOString().slice(0, 10)) {
        return res.status(400).json({ error: 'Confirm CWS approval and provide the approver and document date.' });
      }
      const { store, mode } = await loadStore();
      const asset = store.assets.find(a => a.id === req.params.id && a.type === 'document');
      if (!asset) return res.status(404).json({ error: 'Document not found.' });
      let link: URL;
      try { link = new URL(asset.drive_link); } catch { return res.status(400).json({ error: 'Original link is missing.' }); }
      if (link.protocol !== 'https:' || !asset.extracted_text?.trim()) {
        return res.status(400).json({ error: 'Original HTTPS link and extracted text are required.' });
      }
      const changes = { doc_approved: true, doc_date: date, approved_by: approved_by.trim(),
        approved_date: new Date().toISOString().slice(0, 10) };
      if (mode === 'supabase') {
        const response = await supabaseFetch('assets?id=eq.' + encodeURIComponent(asset.id), {
          method: 'PATCH', body: JSON.stringify(changes),
        });
        if (!response.ok) throw new Error('Source approval could not be saved.');
      } else {
        Object.assign(asset, changes);
        saveLocalStore(store);
      }
      return res.json({ ok: true, confirmed_by: req.identity?.id });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'Source confirmation failed.' });
    }
  });
  app.post('/api/facts/sources/:id/revoke', requireAdmin, async (req, res) => {
    try {
      const { store, mode } = await loadStore();
      const asset = store.assets.find(a => a.id === req.params.id && a.type === 'document');
      if (!asset) return res.status(404).json({ error: 'Document not found.' });
      const changes = { doc_approved: false };
      if (mode === 'supabase') {
        const response = await supabaseFetch('assets?id=eq.' + encodeURIComponent(asset.id), {
          method: 'PATCH', body: JSON.stringify(changes),
        });
        if (!response.ok) throw new Error('Source revocation failed.');
      } else {
        Object.assign(asset, changes);
        saveLocalStore(store);
      }
      return res.json({ ok: true });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'Revocation failed.' });
    }
  });
  app.post('/api/facts/sources/:id/metadata', requireAdmin, async (req, res) => {
    try {
      const { text, rights_status, rights_confirmed } = req.body || {};
      const changes: Record<string, unknown> = {};
      if (text !== undefined) {
        if (typeof text !== 'string' || !text.trim() || text.length > 1000000) {
          return res.status(400).json({ error: 'Provide extracted text up to 1,000,000 characters.' });
        }
        changes.extracted_text = text.trim();
        changes.doc_approved = false;
      }
      if (rights_status !== undefined) {
        if (!['cleared', 'restricted', 'unknown'].includes(rights_status) || rights_confirmed !== true) {
          return res.status(400).json({ error: 'Confirm the recorded usage rights.' });
        }
        changes.rights_status = rights_status;
      }
      if (!Object.keys(changes).length) return res.status(400).json({ error: 'No changes supplied.' });
      const { store, mode } = await loadStore();
      const asset = store.assets.find(a => a.id === req.params.id && a.type === 'document');
      if (!asset) return res.status(404).json({ error: 'Document not found.' });
      if (mode === 'supabase') {
        const response = await supabaseFetch('assets?id=eq.' + encodeURIComponent(asset.id), {
          method: 'PATCH', body: JSON.stringify(changes),
        });
        if (!response.ok) throw new Error('Document metadata could not be saved.');
      } else {
        Object.assign(asset, changes);
        saveLocalStore(store);
      }
      return res.json({ ok: true });
    } catch (err) {
      return res.status(503).json({ error: err instanceof Error ? err.message : 'Update failed.' });
    }
  });
}
