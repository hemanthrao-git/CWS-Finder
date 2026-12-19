import type { Express } from 'express';
import type { Asset, FactReport, SpeciesTag } from '../types.ts';
import { getSupabaseConfig, normalizeSupabaseAsset, ensureLocalStore, saveLocalStore, supabaseFetch, loadStore, getGeminiClient } from './store.ts';
export function registerAdmin(app: Express) {
  // Delete single indexed record (does not delete file in Drive)
  app.delete('/api/assets/:id', async (req, res) => {
    try {
      const sb = getSupabaseConfig();
      if (sb) {
        const delRes = await supabaseFetch(`assets?id=eq.${encodeURIComponent(req.params.id)}`, {
          method: 'DELETE',
        });
        if (!delRes.ok) {
          return res.status(delRes.status).json({ error: await delRes.text() });
        }
        return res.json({ ok: true });
      }
      const store = ensureLocalStore();
      store.assets = store.assets.filter((a) => a.id !== req.params.id);
      saveLocalStore(store);
      return res.json({ ok: true });
    } catch (err: unknown) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Delete failed' });
    }
  });

  // Resolve / update asset in Review Queue
  app.patch('/api/review/:id', async (req, res) => {
    try {
      const { store, mode } = await loadStore();
      const idx = store.assets.findIndex((a) => a.id === req.params.id);
      if (idx === -1) {
        return res.status(404).json({ error: 'Asset not found.' });
      }

      const current = store.assets[idx];
      const updates = req.body || {};
      const updatedPhotographer =
        typeof updates.photographer === 'string' && updates.photographer.trim()
          ? updates.photographer.trim()
          : current.photographer;
      const updatedRightsStatus = (
        updates.rights_status === 'cleared' ||
        updates.rights_status === 'restricted' ||
        updates.rights_status === 'unknown'
          ? updates.rights_status
          : current.rights_status
      ) as Asset['rights_status'];
      const updatedUsageRights =
        typeof updates.usage_rights === 'string' && updates.usage_rights.trim()
          ? updates.usage_rights.trim()
          : current.usage_rights;

      const updatedTags = Array.isArray(updates.species_tags)
        ? updates.species_tags
        : current.species_tags.map((t) => ({ ...t, verified: true }));

      const markResolved = updates.resolve === true;

      const updated: Asset = {
        ...current,
        photographer: updatedPhotographer,
        rights_status: updatedRightsStatus,
        usage_rights: updatedUsageRights,
        species_tags: updatedTags,
        needs_review: markResolved ? false : current.needs_review,
        review_reasons: markResolved ? [] : current.review_reasons,
      };

      if (mode === 'supabase') {
        const patchRes = await supabaseFetch(`assets?id=eq.${encodeURIComponent(req.params.id)}`, {
          method: 'PATCH',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify({
            photographer: updated.photographer,
            rights_status: updated.rights_status,
            usage_rights: updated.usage_rights,
            species_tags: updated.species_tags,
            needs_review: updated.needs_review,
            review_reasons: updated.review_reasons,
          }),
        });
        if (!patchRes.ok) {
          return res.status(patchRes.status).json({ error: await patchRes.text() });
        }
        const rows = (await patchRes.json()) as Record<string, unknown>[];
        return res.json({ asset: rows[0] ? normalizeSupabaseAsset(rows[0]) : updated });
      }

      store.assets[idx] = updated;
      saveLocalStore(store);
      return res.json({ asset: updated });
    } catch (err: unknown) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Update failed' });
    }
  });

  // Flagged Fact Answer reports ("Report wrong answer")
  app.get('/api/reports', async (_req, res) => {
    try {
      const { store } = await loadStore();
      res.json({ reports: store.reports });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load reports' });
    }
  });

  app.post('/api/reports', async (req, res) => {
    try {
      const body = req.body || {};
      if (!body.query || !body.reason) {
        return res.status(400).json({ error: 'Query and reason are required.' });
      }

      const mode = getSupabaseConfig() ? 'supabase' : 'local';
      if (mode === 'supabase') {
        const insRes = await supabaseFetch('fact_reports', {
          method: 'POST',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify({
            query: String(body.query),
            answer: String(body.answer || ''),
            source_names: Array.isArray(body.source_names) ? body.source_names : [],
            reported_by: req.identity?.email || req.identity?.id || 'CWS Staff',
            reason: String(body.reason),
            status: 'open',
          }),
        });
        if (!insRes.ok) {
          return res.status(insRes.status).json({ error: await insRes.text() });
        }
        const rows = (await insRes.json()) as FactReport[];
        return res.status(201).json({ report: rows[0] });
      }

      const store = ensureLocalStore();
      const report: FactReport = {
        id: `rep-${Date.now().toString(36)}`,
        query: String(body.query),
        answer: String(body.answer || ''),
        source_names: Array.isArray(body.source_names) ? body.source_names : [],
        reported_by: req.identity?.email || req.identity?.id || 'CWS Staff',
        reason: String(body.reason),
        status: 'open',
        created_at: new Date().toISOString(),
      };
      store.reports.unshift(report);
      saveLocalStore(store);
      return res.status(201).json({ report });
    } catch (err: unknown) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create report' });
    }
  });

  app.patch('/api/reports/:id', async (req, res) => {
    try {
      const nextStatus = req.body?.status === 'open' ? 'open' : 'resolved';
      if (getSupabaseConfig()) {
        const patchRes = await supabaseFetch(`fact_reports?id=eq.${encodeURIComponent(req.params.id)}`, {
          method: 'PATCH',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify({ status: nextStatus }),
        });
        if (!patchRes.ok) return res.status(patchRes.status).json({ error: await patchRes.text() });
        const rows = (await patchRes.json()) as FactReport[];
        return res.json({ report: rows[0] });
      }

      const store = ensureLocalStore();
      const idx = store.reports.findIndex((r) => r.id === req.params.id);
      if (idx === -1) return res.status(404).json({ error: 'Report not found.' });
      store.reports[idx].status = nextStatus;
      saveLocalStore(store);
      return res.json({ report: store.reports[idx] });
    } catch (err: unknown) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Update failed' });
    }
  });

  // Clear all indexed records (leaves Google Drive untouched)
}
