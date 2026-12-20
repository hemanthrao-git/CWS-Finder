import type { Express } from 'express';
import type { Asset, FactReport, SpeciesTag } from '../types.ts';
import { getSupabaseConfig, normalizeSupabaseAsset, ensureLocalStore, saveLocalStore, supabaseFetch, loadStore, getGeminiClient } from './store.ts';
export function registerMeta(app: Express) {
  // Health, storage mode & facets metadata
  app.get('/api/meta', async (req, res) => {
    try {
      if (req.identity?.role === 'reader') {
        if (getSupabaseConfig()) {
          const response = await supabaseFetch('rpc/cws_reader_meta', { method: 'POST', body: '{}' });
          if (!response.ok) return res.status(502).json({ error: 'Reader metadata migration required.' });
          return res.json({ ...(await response.json()), storage_mode: 'supabase' });
        }
        const assets = ensureLocalStore().assets.filter(a => a.rights_status === 'cleared');
        const unique = (values: string[]) => [...new Set(values.filter(Boolean))].sort();
        return res.json({ storage_mode: 'local', total_accessible: assets.length,
          needs_review_count: 0, open_reports_count: 0, facets: {
            programmes: unique(assets.map(a => a.programme)), places: unique(assets.map(a => a.place)),
            photographers: unique(assets.map(a => a.photographer)), events: unique(assets.map(a => a.event)),
            species: unique(assets.flatMap(a => a.species_tags.map(t => t.tag))),
          } });
      }
      if (getSupabaseConfig()) {
        const response = await supabaseFetch('rpc/cws_asset_meta', { method: 'POST', body: '{}' });
        if (!response.ok) return res.status(502).json({ error: 'Database metadata failed. Check the search migration.' });
        return res.json({ ...(await response.json()), storage_mode: 'supabase' });
      }
      const { store, mode } = await loadStore();
      const unique = (arr: string[]) => Array.from(new Set(arr.filter(Boolean))).sort();

      res.json({
        storage_mode: mode,
        total_accessible: store.assets.length,
        needs_review_count: store.assets.filter((a) => a.needs_review).length,
        open_reports_count: store.reports.filter((r) => r.status === 'open').length,
        facets: {
          programmes: unique(store.assets.map((a) => a.programme)),
          species: unique(store.assets.flatMap((a) => a.species_tags.map((s) => s.tag))),
          places: unique(store.assets.map((a) => a.place)),
          photographers: unique(store.assets.map((a) => a.photographer)),
          events: unique(store.assets.map((a) => a.event)),
        },
      });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load metadata' });
    }
  });

}
