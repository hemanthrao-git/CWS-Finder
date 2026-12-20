import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import type { Asset, FactReport, FactReview, SpeciesTag } from '../types.ts';
const DATA_DIR = path.resolve(process.env.CWS_DATA_DIR || 'data');
const DB_FILE = path.join(DATA_DIR, 'cws_index.json');
export interface LocalStore {
  assets: Asset[];
  reports: FactReport[];
  fact_reviews?: FactReview[];
}

export function getSupabaseConfig(): { url: string; key: string } | null {
  const rawUrl = (process.env.SUPABASE_URL || '').trim();
  const url = rawUrl.replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');
  const key = (process.env.SUPABASE_KEY || '').trim();
  if (!url || !key) return null;
  return { url, key };
}

export function normalizeSupabaseAsset(row: Record<string, unknown>): Asset {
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

export function ensureLocalStore(): LocalStore {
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

export function saveLocalStore(store: LocalStore): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(DB_FILE, JSON.stringify(store, null, 2), 'utf-8');
}

export async function supabaseFetch(pathWithQuery: string, init: RequestInit = {}): Promise<Response> {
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

export async function loadStore(): Promise<{ store: LocalStore; mode: 'supabase' | 'local' }> {
  const sb = getSupabaseConfig();
  if (!sb) {
    return { store: ensureLocalStore(), mode: 'local' };
  }

  async function readPages<T>(table: string, order: string): Promise<T[]> {
    const rows: T[] = [];
    const size = 500;
    for (let offset = 0; ; offset += size) {
      const response = await supabaseFetch(`${table}?select=*&order=${order}&limit=${size}&offset=${offset}`);
      if (!response.ok) throw new Error(`Supabase ${table} query failed (${response.status}).`);
      const page = await response.json() as T[];
      rows.push(...page);
      if (page.length < size) return rows;
    }
  }
  const [rawAssets, rawReports] = await Promise.all([
    readPages<Record<string, unknown>>('assets', 'date_taken.desc,id.desc'),
    readPages<FactReport>('fact_reports', 'created_at.desc,id.desc'),
  ]);

  return {
    store: {
      assets: rawAssets.map(normalizeSupabaseAsset),
      reports: rawReports,
    },
    mode: 'supabase',
  };
}

export function getGeminiClient(): GoogleGenAI {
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


