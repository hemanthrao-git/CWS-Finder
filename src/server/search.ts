import type { Express } from 'express';
import type { Asset } from '../types.ts';
import { getSupabaseConfig, supabaseFetch, normalizeSupabaseAsset, ensureLocalStore } from './store.ts';
function animalName(name: string): string {
  return name.trim().toLowerCase().replace(/s$/, '');
}
export function assetMatchesSearch(asset: Asset, query: string, mode: 'AND' | 'OR'): boolean {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return true;
  if (trimmed.includes(',')) {
    const names = trimmed.split(',').map(animalName).filter(Boolean);
    return asset.type === 'photo' && asset.species_tags.some(t => names.includes(animalName(t.tag)));
  }
  if (asset.species_tags.some(t => animalName(t.tag) === animalName(trimmed))) return true;
  const terms = trimmed.split(/\s+/).filter(Boolean);
  const haystack = [
    asset.original_name,
    asset.new_name,
    asset.photographer,
    asset.place,
    asset.programme,
    asset.event,
    asset.description,
    asset.extracted_text || '',
    ...asset.species_tags.map((s) => s.tag),
    ...asset.other_tags,
  ]
    .join(' ')
    .toLowerCase();

  if (mode === 'OR') {
    return terms.some((t) => haystack.includes(t));
  }
  return terms.every((t) => haystack.includes(t));
}


export function registerSearch(app: Express) {
  app.get('/api/assets', async (req, res) => {
    try {
      const str = (key: string) => typeof req.query[key] === 'string' ? req.query[key] as string : '';
      const limit = Math.min(100, Math.max(1, Number.parseInt(str('limit'), 10) || 25));
      const offset = Math.min(10000000, Math.max(0, Number.parseInt(str('offset'), 10) || 0));
      const from = str('dateFrom'), to = str('dateTo');
      const reader = req.identity?.role === 'reader';
      if (reader && str('rightsStatus') && str('rightsStatus') !== 'cleared') {
        return res.json({ storage_mode: getSupabaseConfig() ? 'supabase' : 'local', total: 0, assets: [] });
      }
      if (str('q').includes(',') && str('type') && str('type') !== 'photo') {
        return res.json({ storage_mode: getSupabaseConfig() ? 'supabase' : 'local', total: 0, assets: [] });
      }
      if ([from, to].some(d => d && !/^\d{4}-\d{2}-\d{2}$/.test(d))) {
        return res.status(400).json({ error: 'Invalid date format.' });
      }
      if (getSupabaseConfig()) {
        const response = await supabaseFetch('rpc/cws_search_assets', { method: 'POST', body: JSON.stringify({
          p_q: str('q'), p_mode: str('mode') === 'OR' ? 'OR' : 'AND',
          p_programme: str('programme'), p_species: str('species'), p_place: str('place'),
          p_photographer: str('photographer'), p_event: str('event'), p_type: str('q').includes(',') ? (str('type') || 'photo') : str('type'),
          p_rights: reader ? 'cleared' : str('rightsStatus'), p_from: from || null, p_to: to || null,
          p_review: str('needsReview') === 'true', p_limit: limit, p_offset: offset,
        }) });
        if (!response.ok) return res.status(502).json({ error: 'Database search failed. Check the search migration.' });
        const result = await response.json() as { assets: Record<string, unknown>[]; total: number };
        return res.json({ storage_mode: 'supabase', total: result.total, assets: result.assets.map(normalizeSupabaseAsset) });
      }
      const matched = ensureLocalStore().assets.filter(a =>
        (!reader || a.rights_status === 'cleared') &&
        assetMatchesSearch(a, str('q'), str('mode') === 'OR' ? 'OR' : 'AND') &&
        (!str('programme') || a.programme === str('programme')) &&
        (!str('species') || a.species_tags.some(t => t.tag === str('species'))) &&
        (!str('place') || a.place === str('place')) &&
        (!str('photographer') || a.photographer === str('photographer')) &&
        (!str('event') || a.event === str('event')) &&
        (!str('type') || a.type === str('type')) &&
        (!str('rightsStatus') || a.rights_status === str('rightsStatus')) &&
        (!from || a.date_taken.slice(0,10) >= from) && (!to || a.date_taken.slice(0,10) <= to) &&
        (str('needsReview') !== 'true' || a.needs_review)
      ).sort((a,b) => b.date_taken.localeCompare(a.date_taken) || b.id.localeCompare(a.id));
      return res.json({ storage_mode: 'local', total: matched.length, assets: matched.slice(offset, offset + limit) });
    } catch { return res.status(500).json({ error: 'Search failed.' }); }
  });
}
