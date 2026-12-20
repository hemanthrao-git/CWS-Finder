import type { Express } from 'express';
import type { Asset } from '../types.ts';
import { getSupabaseConfig, ensureLocalStore, supabaseFetch, loadStore, normalizeSupabaseAsset } from './store.ts';

function facetsFor(assets: Asset[]) {
  const unique = (values: string[]) => [...new Set(values.filter(Boolean))].sort();
  return {
    programmes: unique(assets.map(a => a.programme)), places: unique(assets.map(a => a.place)),
    photographers: unique(assets.map(a => a.photographer)), events: unique(assets.map(a => a.event)),
    species: unique(assets.flatMap(a => a.species_tags.map(t => t.tag))),
  };
}

// Older installations may have the search migration without the reader metadata RPC.
// The fallback uses the same rights restriction as reader search.
async function readerMetadata() {
  const response = await supabaseFetch('rpc/cws_reader_meta', { method: 'POST', body: '{}' });
  if (response.ok) return { ...(await response.json()), storage_mode: 'supabase' };
  const assets: Asset[] = [];
  let offset = 0;
  while (true) {
    const page = await supabaseFetch('rpc/cws_search_assets', { method: 'POST', body: JSON.stringify({
      p_rights: 'cleared', p_limit: 100, p_offset: offset,
    }) });
    if (!page.ok) throw new Error('Reader search metadata unavailable.');
    const data = await page.json() as { assets: Record<string, unknown>[]; total: number };
    if (!Array.isArray(data.assets)) throw new Error('Invalid search metadata.');
    assets.push(...data.assets.map(normalizeSupabaseAsset).filter(a => a.rights_status === 'cleared'));
    offset += data.assets.length;
    if (!data.assets.length || offset >= data.total) break;
  }
  return { storage_mode: 'supabase', total_accessible: assets.length,
    needs_review_count: 0, open_reports_count: 0, facets: facetsFor(assets) };
}

export function registerMeta(app: Express) {
  app.get('/api/meta', async (req, res) => {
    try {
      if (req.identity?.role === 'reader') {
        if (getSupabaseConfig()) return res.json(await readerMetadata());
        const assets = ensureLocalStore().assets.filter(a => a.rights_status === 'cleared');
        return res.json({ storage_mode: 'local', total_accessible: assets.length,
          needs_review_count: 0, open_reports_count: 0, facets: facetsFor(assets) });
      }
      if (getSupabaseConfig()) {
        const response = await supabaseFetch('rpc/cws_asset_meta', { method: 'POST', body: '{}' });
        if (!response.ok) throw new Error('Metadata unavailable.');
        return res.json({ ...(await response.json()), storage_mode: 'supabase' });
      }
      const { store, mode } = await loadStore();
      return res.json({ storage_mode: mode, total_accessible: store.assets.length,
        needs_review_count: store.assets.filter(a => a.needs_review).length,
        open_reports_count: store.reports.filter(r => r.status === 'open').length,
        facets: facetsFor(store.assets) });
    } catch {
      return res.status(503).json({ error: 'Search information is temporarily unavailable. Please refresh.' });
    }
  });
}
