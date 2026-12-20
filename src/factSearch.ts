import type { FactAnswerResponse } from './types.ts';

export interface FactSource {
  id: string;
  name: string;
  approved: boolean;
  date?: string;
  link?: string;
  text?: string;
  approvedBy?: string;
}

const stop = new Set('what which when where who how many much is are was were the a an of in on at to for from and or did does do tell me about according document documents please'.split(' '));
function words(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) || [])
    .filter(w => !stop.has(w))
    .map(w => w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
}

// PDF exports and copied passages can contain line continuations inside words.
export function normalizeDocumentText(text: string): string {
  return text
    .replace(/\\[ \t]*\r?\n/g, '\n')
    .replace(/([a-z])-\s*\r?\n\s*([a-z])/gi, '$1-$2')
    .replace(/\s+/g, ' ')
    .trim();
}

export function validDocumentDate(date?: string): boolean {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(date + 'T00:00:00Z');
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

export function searchFacts(question: string, sources: FactSource[]): FactAnswerResponse {
  const approved = sources.filter(s => s.approved === true);
  const unknown: FactAnswerResponse = {
    known: false, answer: 'I do not know. No approved source found.',
    citations: [], searched_approved_count: approved.length,
  };
  const terms = [...new Set(words(question))];
  if (!terms.length) return unknown;
  const hits: { source: FactSource; sentence: string }[] = [];
  let uncertainEvidence = false;
  for (const source of approved) {
    let validLink = false;
    try { validLink = new URL(source.link || '').protocol === 'https:'; } catch { /* missing link */ }
    if (!source.name || !validDocumentDate(source.date) || !validLink || !source.text) continue;
    for (const sentence of normalizeDocumentText(source.text).split(/(?<=[.!?])\s+/).filter(Boolean)) {
      const tokens = new Set(words(sentence));
      if (!terms.every(t => tokens.has(t))) continue;
      if (/\b(no|not|never|unknown|unconfirmed|uncertain)\b/i.test(sentence) ||
          (/\bhow many\b/i.test(question) && !/\d/.test(sentence))) {
        uncertainEvidence = true;
        continue;
      }
      hits.push({ source, sentence: sentence.trim() });
    }
  }
  if (!hits.length || uncertainEvidence) return unknown;
  // Return source text verbatim. Avoid choosing between potentially conflicting statements.
  const unique = [...new Map(hits.map(h => [h.sentence, h])).values()];
  if (unique.length !== 1) return unknown;
  const { source, sentence } = unique[0];
  return {
    known: true, answer: sentence, searched_approved_count: approved.length,
    citations: [{ asset_id: source.id, source_name: source.name, doc_version: '',
      doc_date: source.date!, approved_by: source.approvedBy || '', drive_link: source.link!, excerpt: sentence }],
  };
}
