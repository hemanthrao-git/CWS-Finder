import type { Express } from 'express';
import type { Asset, FactReport, SpeciesTag } from '../types.ts';
import { getSupabaseConfig, normalizeSupabaseAsset, ensureLocalStore, saveLocalStore, supabaseFetch, loadStore, getGeminiClient } from './store.ts';
import { Type } from '@google/genai';
import { validDocumentDate } from '../factSearch.ts';
let lastGeocodeTimestamp = 0;
export function registerIngestion(app: Express) {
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
      if (body.type === 'document' && body.doc_approved === true &&
        (!String(body.approved_by || '').trim() || !validDocumentDate(body.doc_date) ||
          !/^https:\/\//i.test(String(body.drive_link || '')))) {
        return res.status(400).json({ error: 'Approved documents require a confirmed approver, date and original HTTPS link.' });
      }
      if (body.exif_date && Number.isNaN(new Date(String(body.exif_date)).getTime())) {
        return res.status(400).json({ error: 'Invalid EXIF date.' });
      }
      if (body.species_tags !== undefined && (!Array.isArray(body.species_tags) ||
        body.species_tags.some((t: SpeciesTag) => !t || typeof t.tag !== 'string' ||
          typeof t.confidence !== 'number' || !Number.isFinite(t.confidence) ||
          t.confidence < 0 || t.confidence > 1))) {
        return res.status(400).json({ error: 'Invalid species tags.' });
      }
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

}
