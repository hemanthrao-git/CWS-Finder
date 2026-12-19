import fs from 'fs';
import path from 'path';
import express from 'express';
import dotenv from 'dotenv';
import { searchFacts, validDocumentDate } from './src/factSearch.ts';
import { demoSources } from './src/factDemo.ts';
import { refreshSupabaseSession } from './src/utils/supabase/middleware.ts';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';
import type {
  Asset,
  FactAnswerResponse,
  FactCitation,
  FactConflict,
  FactReport,
  SpeciesTag,
} from './src/types.ts';

dotenv.config({ path: ['.env.local', '.env'] });

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'cws_index.json');

interface LocalStore {
  assets: Asset[];
  reports: FactReport[];
}

function getSupabaseConfig(): { url: string; key: string } | null {
  const rawUrl = (process.env.SUPABASE_URL || '').trim();
  const url = rawUrl.replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');
  const key = (process.env.SUPABASE_KEY || '').trim();
  if (!url || !key) return null;
  return { url, key };
}

function normalizeSupabaseAsset(row: Record<string, unknown>): Asset {
  const driveFileId = String(row.drive_file_id || '');
  const type = (
    row.type === 'video' || row.type === 'document' ? row.type : 'photo'
  ) as Asset['type'];
  const rawThumb = String(row.thumbnail_url || '');
  const thumbnailUrl =
    rawThumb ||
    (type !== 'document' && driveFileId
      ? `https://drive.google.com/thumbnail?id=${encodeURIComponent(driveFileId)}&sz=w800`
      : '');

  return {
    id: String(row.id || ''),
    drive_file_id: driveFileId,
    drive_link: String(row.drive_link || ''),
    original_name: String(row.original_name || ''),
    new_name: String(row.new_name || ''),
    type,
    thumbnail_url: thumbnailUrl,
    keyframes: Array.isArray(row.keyframes) && row.keyframes.length > 0 ? row.keyframes : undefined,
    date_taken: String(row.date_taken || new Date().toISOString()),
    date_source: row.date_source === 'exif' ? 'exif' : 'upload_date',
    photographer: String(row.photographer || 'UNKNOWN'),
    camera_model: row.camera_model ? String(row.camera_model) : undefined,
    place: String(row.place || ''),
    gps: String(row.gps || ''),
    programme: String(row.programme || ''),
    species_tags: Array.isArray(row.species_tags) ? (row.species_tags as SpeciesTag[]) : [],
    other_tags: Array.isArray(row.other_tags) ? (row.other_tags as string[]) : [],
    event: String(row.event || ''),
    usage_rights: String(row.usage_rights || 'Unknown'),
    rights_status: (
      row.rights_status === 'cleared' || row.rights_status === 'restricted'
        ? row.rights_status
        : 'unknown'
    ) as Asset['rights_status'],
    description: String(row.description || ''),
    extracted_text: row.extracted_text ? String(row.extracted_text) : undefined,
    doc_date: row.doc_date ? String(row.doc_date) : undefined,
    doc_version: row.doc_version ? String(row.doc_version) : undefined,
    doc_approved: Boolean(row.doc_approved),
    approved_by: row.approved_by ? String(row.approved_by) : undefined,
    approved_date: row.approved_date ? String(row.approved_date) : undefined,
    indexed_at: String(row.indexed_at || new Date().toISOString()),
    needs_review: Boolean(row.needs_review),
    review_reasons: Array.isArray(row.review_reasons) ? (row.review_reasons as string[]) : [],
    file_hash: String(row.file_hash || driveFileId),
  };
}

function ensureLocalStore(): LocalStore {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_FILE)) {
    const empty: LocalStore = { assets: [], reports: [] };
    fs.writeFileSync(DB_FILE, JSON.stringify(empty, null, 2), 'utf-8');
    return empty;
  }
  const raw = fs.readFileSync(DB_FILE, 'utf-8');
  return JSON.parse(raw) as LocalStore;
}

function saveLocalStore(store: LocalStore): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(DB_FILE, JSON.stringify(store, null, 2), 'utf-8');
}

async function supabaseFetch(pathWithQuery: string, init: RequestInit = {}): Promise<Response> {
  const sb = getSupabaseConfig();
  if (!sb) throw new Error('Supabase not configured');
  const headers = new Headers(init.headers || {});
  headers.set('apikey', sb.key);
  if (sb.key.startsWith('eyJ')) {
    headers.set('Authorization', `Bearer ${sb.key}`);
  }
  headers.set('User-Agent', 'CWS-Finder-Server/1.0');
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(`${sb.url}/rest/v1/${pathWithQuery}`, { ...init, headers });
}

async function loadStore(): Promise<{ store: LocalStore; mode: 'supabase' | 'local' }> {
  const sb = getSupabaseConfig();
  if (!sb) {
    return { store: ensureLocalStore(), mode: 'local' };
  }

  const [assetsRes, reportsRes] = await Promise.all([
    supabaseFetch('assets?select=*&order=date_taken.desc'),
    supabaseFetch('fact_reports?select=*&order=created_at.desc'),
  ]);

  if (!assetsRes.ok) {
    throw new Error(`Supabase assets query failed (${assetsRes.status}): ${await assetsRes.text()}`);
  }
  if (!reportsRes.ok) {
    throw new Error(`Supabase fact_reports query failed (${reportsRes.status}): ${await reportsRes.text()}`);
  }

  const rawAssets = (await assetsRes.json()) as Record<string, unknown>[];
  const rawReports = (await reportsRes.json()) as FactReport[];

  return {
    store: {
      assets: rawAssets.map(normalizeSupabaseAsset),
      reports: rawReports,
    },
    mode: 'supabase',
  };
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function assetMatchesSearch(asset: Asset, query: string, mode: 'AND' | 'OR'): boolean {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return true;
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

function tokenizeQuestion(q: string): string[] {
  const stopWords = new Set([
    'what', 'is', 'the', 'in', 'of', 'for', 'and', 'or', 'are', 'was', 'were',
    'how', 'many', 'much', 'where', 'when', 'who', 'which', 'did', 'do', 'does',
    'a', 'an', 'to', 'at', 'by', 'on', 'with', 'from', 'about', 'estimated',
  ]);
  return q
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !stopWords.has(w));
}

let lastGeocodeTimestamp = 0;

async function startServer() {
  ensureLocalStore();
  const app = express();
  app.use(express.json({ limit: '15mb' }));
  app.use('/api', refreshSupabaseSession);

  // Health, storage mode & facets metadata
  app.get('/api/meta', async (_req, res) => {
    try {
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

  // Search assets with AND/OR and 8 filters
  app.get('/api/assets', async (req, res) => {
    try {
      const { store, mode: storageMode } = await loadStore();

      const q = String(req.query.q || '');
      const mode = req.query.mode === 'OR' ? 'OR' : 'AND';
      const programme = String(req.query.programme || '');
      const species = String(req.query.species || '');
      const place = String(req.query.place || '');
      const photographer = String(req.query.photographer || '');
      const event = String(req.query.event || '');
      const type = String(req.query.type || '');
      const rightsStatus = String(req.query.rightsStatus || '');
      const dateFrom = String(req.query.dateFrom || '');
      const dateTo = String(req.query.dateTo || '');
      const needsReviewOnly = req.query.needsReview === 'true';

      const matched = store.assets.filter((asset) => {
        if (!assetMatchesSearch(asset, q, mode)) return false;
        if (programme && asset.programme !== programme) return false;
        if (species && !asset.species_tags.some((s) => s.tag === species)) return false;
        if (place && asset.place !== place) return false;
        if (photographer && asset.photographer !== photographer) return false;
        if (event && asset.event !== event) return false;
        if (type && asset.type !== type) return false;
        if (rightsStatus && asset.rights_status !== rightsStatus) return false;
        if (dateFrom && asset.date_taken.slice(0, 10) < dateFrom) return false;
        if (dateTo && asset.date_taken.slice(0, 10) > dateTo) return false;
        if (needsReviewOnly && !asset.needs_review) return false;
        return true;
      });

      const sorted = [...matched].sort((a, b) => b.date_taken.localeCompare(a.date_taken));

      res.json({
        storage_mode: storageMode,
        assets: sorted,
        total: sorted.length,
      });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Search failed' });
    }
  });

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

  app.post('/api/geocode', async (req, res) => {
    try {
      const gps = String(req.body?.gps || '').trim();
      const [latStr, lonStr] = gps.split(',').map((s) => s.trim());
      if (!latStr || !lonStr || Number.isNaN(Number(latStr)) || Number.isNaN(Number(lonStr))) {
        return res.status(400).json({ error: 'Invalid GPS coordinates. Use "lat, lon".' });
      }

      const elapsed = Date.now() - lastGeocodeTimestamp;
      if (elapsed < 1050) {
        await new Promise((r) => setTimeout(r, 1050 - elapsed));
      }
      lastGeocodeTimestamp = Date.now();

      const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(latStr)}&lon=${encodeURIComponent(lonStr)}`;
      const upstream = await fetch(url, {
        headers: {
          'User-Agent': 'CWS-Finder-Prototype/1.0 (Centre for Wildlife Studies)',
        },
      });
      if (!upstream.ok) {
        return res.status(502).json({ error: `Nominatim returned HTTP ${upstream.status}` });
      }
      const data = (await upstream.json()) as { display_name?: string };
      return res.json({ place: data.display_name || `${latStr}, ${lonStr}` });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Geocoding failed.';
      return res.status(500).json({ error: message });
    }
  });

  // Ingest / upload new record (rename + EXIF fallback + 3-5 video keyframes + Gemini Vision)
  app.post('/api/ingest/simulate', async (req, res) => {
    try {
      const { store, mode } = await loadStore();
      const body = req.body || {};
      const originalName = String(body.original_name || 'IMG_0001.jpg').trim();
      const fileHash = String(body.file_hash || `hash-${originalName.toLowerCase()}`).trim();
      const type = (body.type === 'video' || body.type === 'document' ? body.type : 'photo') as Asset['type'];

      const existingDup = store.assets.find((a) => a.file_hash === fileHash);
      if (existingDup) {
        return res.status(409).json({
          error: `Duplicate upload detected: "${originalName}" matches already-indexed file "${existingDup.new_name}" (hash: ${fileHash}).`,
          existing_asset: existingDup,
        });
      }

      const photographerInput = String(body.photographer || '').trim();
      const photographer = photographerInput || 'UNKNOWN';
      const hasExifDate = Boolean(body.exif_date);
      const dateTaken = hasExifDate
        ? new Date(String(body.exif_date)).toISOString()
        : new Date().toISOString();
      const dateSource: Asset['date_source'] = hasExifDate ? 'exif' : 'upload_date';

      const stamp = dateTaken.slice(0, 10) + '_' + dateTaken.slice(11, 19).replace(/:/g, '');
      const cleanPhotographer = photographer.toUpperCase().replace(/[^A-Z0-9]/g, '') || 'UNKNOWN';
      const shortId = Math.random().toString(36).substring(2, 7).toUpperCase();
      const extMatch = originalName.match(/\.[a-z0-9]+$/i);
      const ext = extMatch ? extMatch[0].toLowerCase() : type === 'video' ? '.mp4' : type === 'document' ? '.pdf' : '.jpg';
      const newName = `${stamp}_${cleanPhotographer}_${shortId}${ext}`;

      const rightsStatus = (
        body.rights_status === 'cleared' || body.rights_status === 'restricted'
          ? body.rights_status
          : 'unknown'
      ) as Asset['rights_status'];

      let speciesTags: SpeciesTag[] = [];
      let otherTags: string[] = Array.isArray(body.other_tags) ? body.other_tags : [];
      let description = String(body.description || '').trim();

      const frames: { mimeType: string; data: string }[] = Array.isArray(body.frames) ? body.frames : [];
      if (body.run_gemini_vision && frames.length > 0 && type !== 'document') {
        const ai = getGeminiClient();
        const parts = [
          {
            text:
              type === 'video'
                ? `Analyze these ${frames.length} extracted video keyframes for Centre for Wildlife Studies. Identify wildlife species (common & scientific name if confident), habitat/scene, and key objects. Return JSON.`
                : 'Analyze this wildlife field photograph for Centre for Wildlife Studies. Identify wildlife species, scene, and key objects. Return JSON.',
          },
          ...frames.slice(0, 5).map((f) => ({
            inlineData: {
              mimeType: f.mimeType || 'image/jpeg',
              data: f.data,
            },
          })),
        ];

        const visionRes = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: { parts },
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                species_tags: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      tag: { type: Type.STRING },
                      confidence: { type: Type.NUMBER },
                    },
                  },
                },
                other_tags: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                description: { type: Type.STRING },
              },
            },
          },
        });

        const parsed = JSON.parse((visionRes.text || '{}').trim());
        speciesTags = (parsed.species_tags || []).map((t: { tag: string; confidence: number }) => ({
          tag: t.tag,
          confidence: Number(t.confidence || 0),
          verified: Number(t.confidence || 0) >= 0.75,
        }));
        otherTags = Array.from(new Set([...otherTags, ...(parsed.other_tags || [])]));
        if (parsed.description) description = parsed.description;
      } else if (Array.isArray(body.species_tags)) {
        speciesTags = body.species_tags;
      }

      const reviewReasons: string[] = [];
      if (photographer === 'UNKNOWN') reviewReasons.push('Missing photographer in Upload Form Sheet');
      if (rightsStatus === 'unknown') reviewReasons.push('Unknown usage rights');
      if (dateSource === 'upload_date' && type !== 'document') reviewReasons.push('No EXIF date found — used upload date');
      for (const t of speciesTags) {
        if (!t.verified || t.confidence < 0.75) {
          reviewReasons.push(`Low-confidence tag "${t.tag}" (${t.confidence.toFixed(2)}) marked unverified`);
        }
      }

      const driveFileId = String(body.drive_file_id || `1CWS_${shortId}`).trim();
      const driveLink = String(body.drive_link || (body.drive_file_id ? `https://drive.google.com/file/d/${driveFileId}/view` : '')).trim();

      const newAsset: Asset = {
        id: `ast-${Date.now().toString(36)}`,
        drive_file_id: driveFileId,
        drive_link: driveLink,
        original_name: originalName,
        new_name: newName,
        type,
        thumbnail_url: String(body.thumbnail_url || ''),
        keyframes: Array.isArray(body.keyframes) ? body.keyframes : undefined,
        date_taken: dateTaken,
        date_source: dateSource,
        photographer,
        camera_model: body.camera_model ? String(body.camera_model) : undefined,
        place: String(body.place || '').trim(),
        gps: String(body.gps || '').trim(),
        programme: String(body.programme || '').trim(),
        species_tags: speciesTags,
        other_tags: otherTags,
        event: String(body.event || 'Field Upload').trim(),
        usage_rights:
          String(body.usage_rights || '').trim() ||
          (rightsStatus === 'cleared'
            ? 'Cleared for CWS research & reports'
            : rightsStatus === 'restricted'
            ? 'Restricted — Internal review required'
            : 'Unknown — awaiting rights verification'),
        rights_status: rightsStatus,
        description: description || `Ingested ${type} (${originalName}).`,
        extracted_text: body.extracted_text ? String(body.extracted_text) : undefined,
        doc_date: type === 'document' && validDocumentDate(body.doc_date) ? body.doc_date : undefined,
        doc_version: type === 'document' ? String(body.doc_version || 'v1.0') : undefined,
        doc_approved: type === 'document' ? Boolean(body.doc_approved) : false,
        approved_by: body.doc_approved && body.approved_by ? String(body.approved_by) : undefined,
        approved_date: body.doc_approved && validDocumentDate(body.approved_date) ? body.approved_date : undefined,
        indexed_at: new Date().toISOString(),
        needs_review: reviewReasons.length > 0,
        review_reasons: reviewReasons,
        file_hash: fileHash,
      };

      if (mode === 'supabase') {
        const sbPayload = {
          drive_file_id: newAsset.drive_file_id,
          drive_link: newAsset.drive_link,
          original_name: newAsset.original_name,
          new_name: newAsset.new_name,
          type: newAsset.type,
          thumbnail_url: newAsset.thumbnail_url,
          keyframes: newAsset.keyframes || [],
          date_taken: newAsset.date_taken,
          date_source: newAsset.date_source,
          photographer: newAsset.photographer,
          place: newAsset.place,
          gps: newAsset.gps,
          programme: newAsset.programme,
          species_tags: newAsset.species_tags,
          other_tags: newAsset.other_tags,
          event: newAsset.event,
          usage_rights: newAsset.usage_rights,
          rights_status: newAsset.rights_status,
          description: newAsset.description,
          extracted_text: newAsset.extracted_text || '',
          doc_date: newAsset.doc_date || null,
          doc_version: newAsset.doc_version || 'v1.0',
          doc_approved: newAsset.doc_approved,
          approved_by: newAsset.approved_by || '',
          approved_date: newAsset.approved_date || null,
          needs_review: newAsset.needs_review,
          review_reasons: newAsset.review_reasons,
          file_hash: newAsset.file_hash,
        };
        const insRes = await supabaseFetch('assets', {
          method: 'POST',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify(sbPayload),
        });
        if (!insRes.ok) {
          return res.status(insRes.status).json({ error: await insRes.text() });
        }
        const inserted = (await insRes.json()) as Record<string, unknown>[];
        return res.status(201).json({ asset: normalizeSupabaseAsset(inserted[0] || sbPayload) });
      }

      store.assets.unshift(newAsset);
      saveLocalStore(store);

      return res.status(201).json({ asset: newAsset });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Ingestion failed.';
      return res.status(500).json({ error: message });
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
            reported_by: String(body.reported_by || 'CWS Staff'),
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
        reported_by: String(body.reported_by || 'CWS Staff'),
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
  app.post('/api/reset', async (_req, res) => {
    try {
      if (getSupabaseConfig()) {
        await supabaseFetch('assets?id=not.is.null', { method: 'DELETE' });
        await supabaseFetch('fact_reports?id=not.is.null', { method: 'DELETE' });
        return res.json({ ok: true, mode: 'supabase' });
      }
      saveLocalStore({ assets: [], reports: [] });
      return res.json({ ok: true, mode: 'local' });
    } catch (err: unknown) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Clear failed' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    const mode = getSupabaseConfig() ? 'Supabase Live' : 'Local Empty Index';
    console.log(`CWS Finder server listening on http://localhost:${PORT} [${mode}]`);
  });
}

startServer();
