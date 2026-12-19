import type { Express } from 'express';
import type { Asset, FactReport, SpeciesTag } from '../types.ts';
import { getSupabaseConfig, normalizeSupabaseAsset, ensureLocalStore, saveLocalStore, supabaseFetch, loadStore, getGeminiClient } from './store.ts';
import { searchFacts } from '../factSearch.ts';
import { demoSources } from '../factDemo.ts';
export function registerFacts(app: Express) {
  // Fact Answers: STRICT approved-only documents + conflict detection
  app.post('/api/facts/ask', async (req, res) => {
    try {
      const question = String(req.body?.question || '').trim();
      if (!question || question.length > 1000) return res.status(400).json({ error: 'Enter a question of at most 1000 characters.' });
      if (req.body?.demo === true) return res.json(searchFacts(question, demoSources, true));
      const { store } = await loadStore();
      const sources = store.assets.filter(a => a.type === 'document').map(a => ({
        id: a.id, name: a.original_name, approved: a.doc_approved === true,
        date: a.doc_date, link: a.drive_link, text: a.extracted_text, approvedBy: a.approved_by,
      }));
      return res.json(searchFacts(question, sources));
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Fact search failed.' });
    }
  });

}
