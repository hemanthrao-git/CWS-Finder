import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileText,
  Film,
  Image as ImageIcon,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type { Asset } from '../types.ts';

interface Facets {
  programmes: string[];
  species: string[];
  places: string[];
  photographers: string[];
  events: string[];
}

interface SearchWorkspaceProps {
  isAdmin: boolean;
  refreshTrigger: number;
  storageMode: 'supabase' | 'local';
  onIndexChanged: () => void;
}

export function SearchWorkspace({
  refreshTrigger,
  isAdmin,
  storageMode,
  onIndexChanged,
}: SearchWorkspaceProps) {
  const [query, setQuery] = useState('');
  const [offset, setOffset] = useState(0);
  const [total, setTotal] = useState(0);
  const pageSize = 25;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [mode, setMode] = useState<'AND' | 'OR'>('AND');
  const [programme, setProgramme] = useState('');
  const [species, setSpecies] = useState('');
  const [place, setPlace] = useState('');
  const [photographer, setPhotographer] = useState('');
  const [event, setEvent] = useState('');
  const [type, setType] = useState('');
  const [rightsStatus, setRightsStatus] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [assets, setAssets] = useState<Asset[]>([]);
  const [facets, setFacets] = useState<Facets>({
    programmes: [],
    species: [],
    places: [],
    photographers: [],
    events: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedAsset, setSelectedAsset] = useState<Asset | null>(null);
  const [brokenThumbs, setBrokenThumbs] = useState<Record<string, boolean>>({});
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadFacets() {
      try {
        const res = await fetch('/api/meta');
        if (!res.ok) return;
        const data = await res.json();
        if (active && data.facets) {
          setFacets(data.facets);
        }
      } catch {
        // Facets are non-blocking
      }
    }
    loadFacets();
    return () => {
      active = false;
    };
  }, [refreshTrigger]);

  useEffect(() => {
    let active = true;
    async function runSearch() {
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams();
        if (query) params.set('q', query);
        params.set('mode', mode);
        params.set('limit', String(pageSize));
        params.set('offset', String(offset));
        if (programme) params.set('programme', programme);
        if (species) params.set('species', species);
        if (place) params.set('place', place);
        if (photographer) params.set('photographer', photographer);
        if (event) params.set('event', event);
        if (type) params.set('type', type);
        if (rightsStatus) params.set('rightsStatus', rightsStatus);
        if (dateFrom) params.set('dateFrom', dateFrom);
        if (dateTo) params.set('dateTo', dateTo);

        const res = await fetch(`/api/assets?${params.toString()}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Search failed');
        if (active) {
          setAssets(data.assets || []);
          setTotal(data.total || 0);
        }
      } catch (err: unknown) {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load assets');
      } finally {
        if (active) setLoading(false);
      }
    }
    const timer = setTimeout(runSearch, 150);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [
    query,
    offset,
    mode,
    programme,
    species,
    place,
    photographer,
    event,
    type,
    rightsStatus,
    dateFrom,
    dateTo,
    refreshTrigger,
  ]);

  useEffect(() => {
    setOffset(0);
  }, [query, mode, programme, species, place, photographer, event, type, rightsStatus, dateFrom, dateTo]);

  function clearFilters() {
    setQuery('');
    setMode('AND');
    setProgramme('');
    setSpecies('');
    setPlace('');
    setPhotographer('');
    setEvent('');
    setType('');
    setRightsStatus('');
    setDateFrom('');
    setDateTo('');
  }

  const activeFilters = [
    { label: type, clear: () => setType('') },
    { label: rightsStatus, clear: () => setRightsStatus('') },
    { label: programme, clear: () => setProgramme('') },
    { label: species, clear: () => setSpecies('') },
    { label: place, clear: () => setPlace('') },
    { label: photographer, clear: () => setPhotographer('') },
    { label: event, clear: () => setEvent('') },
    { label: dateFrom && `From ${dateFrom}`, clear: () => setDateFrom('') },
    { label: dateTo && `To ${dateTo}`, clear: () => setDateTo('') },
  ].filter(filter => filter.label);

  useEffect(() => {
    if (!selectedAsset) return;
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setSelectedAsset(null);
    }
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [selectedAsset]);

  async function removeAssetFromIndex(assetId: string) {
    setDeleting(true);
    try {
      const res = await fetch(`/api/assets/${encodeURIComponent(assetId)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setSelectedAsset(null);
        onIndexChanged();
      }
    } finally {
      setDeleting(false);
    }
  }

  function renderRightsIndicator(asset: Asset) {
    if (asset.rights_status === 'cleared') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          Cleared Rights
        </span>
      );
    }
    if (asset.rights_status === 'restricted') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          Restricted Rights
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        Unknown Rights — Review Required
      </span>
    );
  }

  return (
    <div className="archive-layout">
      <section className="search-intro">
        <div className="intro-eyebrow">CENTRE FOR WILDLIFE STUDIES</div>
        <h1>Wildlife research archive</h1>
        <p>Explore photographs, field videos and research documents.</p>
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search archive" placeholder="Search species, places, filenames or document text..."
                className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md border border-slate-200 shrink-0">
              <button
                type="button"
                onClick={() => setMode('AND')}
                className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'AND'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Match ALL (AND)
              </button>
              <button
                type="button"
                onClick={() => setMode('OR')}
                className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'OR'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Match ANY (OR)
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span className="font-mono tabular-nums">
              {loading ? 'Querying index...' : `${assets.length} indexed record(s)`}
            </span>
          </div>
        </div>

      </section>
      {/* Left Scientific Facet Filter Column */}
      <aside className={`archive-filters bg-white border border-slate-200 rounded-lg p-4 space-y-4 ${filtersOpen ? 'filters-open' : ''}`}>
        <button type="button" className="mobile-filter-toggle" aria-expanded={filtersOpen}
          onClick={() => setFiltersOpen(!filtersOpen)}>
          <SlidersHorizontal size={16} /> Filters {activeFilters.length > 0 && `(${activeFilters.length})`}
        </button>
        <div className="filter-content space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <SlidersHorizontal className="w-4 h-4 text-slate-500" />
            <span>Filter archive</span>
          </div>
          <button
            type="button"
            onClick={clearFilters}
            className="text-xs font-medium text-teal-700 hover:text-teal-900 cursor-pointer"
          >
            Reset all
          </button>
        </div>

        <div className="space-y-3 text-xs">
          <div>
            <label htmlFor="f-type" className="block font-medium text-slate-700 mb-1">
              Asset Type
            </label>
            <select
              id="f-type"
              value={type}
              onChange={(e) => setType(e.target.value)}
              className="w-full border border-slate-300 rounded-md px-2.5 py-2 bg-white text-slate-900"
            >
              <option value="">All types</option>
              <option value="photo">Photo</option>
              <option value="video">Video</option>
              <option value="document">Document</option>
            </select>
          </div>

          <div>
            <label htmlFor="f-rights" className="block font-medium text-slate-700 mb-1">
              Usage Rights
            </label>
            <select
              id="f-rights"
              value={rightsStatus}
              onChange={(e) => setRightsStatus(e.target.value)}
              className="w-full border border-slate-300 rounded-md px-2.5 py-2 bg-white text-slate-900"
            >
              <option value="">All rights statuses</option>
              <option value="cleared">Cleared</option>
              <option value="restricted">Restricted</option>
              <option value="unknown">Unknown</option>
            </select>
          </div>

          <div>
            <label htmlFor="f-programme" className="block font-medium text-slate-700 mb-1">
              Programme
            </label>
            <select
              id="f-programme"
              value={programme}
              onChange={(e) => setProgramme(e.target.value)}
              className="w-full border border-slate-300 rounded-md px-2.5 py-2 bg-white text-slate-900"
            >
              <option value="">All programmes</option>
              {facets.programmes.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="f-species" className="block font-medium text-slate-700 mb-1">
              Species
            </label>
            <select
              id="f-species"
              value={species}
              onChange={(e) => setSpecies(e.target.value)}
              className="w-full border border-slate-300 rounded-md px-2.5 py-2 bg-white text-slate-900"
            >
              <option value="">All species</option>
              {facets.species.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="f-place" className="block font-medium text-slate-700 mb-1">
              Location
            </label>
            <select
              id="f-place"
              value={place}
              onChange={(e) => setPlace(e.target.value)}
              className="w-full border border-slate-300 rounded-md px-2.5 py-2 bg-white text-slate-900"
            >
              <option value="">All locations</option>
              {facets.places.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="f-photographer" className="block font-medium text-slate-700 mb-1">
              Photographer / Author
            </label>
            <select
              id="f-photographer"
              value={photographer}
              onChange={(e) => setPhotographer(e.target.value)}
              className="w-full border border-slate-300 rounded-md px-2.5 py-2 bg-white text-slate-900"
            >
              <option value="">All contributors</option>
              {facets.photographers.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="f-event" className="block font-medium text-slate-700 mb-1">
              Event / Survey
            </label>
            <select
              id="f-event"
              value={event}
              onChange={(e) => setEvent(e.target.value)}
              className="w-full border border-slate-300 rounded-md px-2.5 py-2 bg-white text-slate-900"
            >
              <option value="">All events</option>
              {facets.events.map((ev) => (
                <option key={ev} value={ev}>
                  {ev}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <div>
              <label htmlFor="f-from" className="block font-medium text-slate-700 mb-1">
                From Date
              </label>
              <input
                id="f-from"
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-2 py-1.5 bg-white font-mono text-xs"
              />
            </div>
            <div>
              <label htmlFor="f-to" className="block font-medium text-slate-700 mb-1">
                To Date
              </label>
              <input
                id="f-to"
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-2 py-1.5 bg-white font-mono text-xs"
              />
            </div>
          </div>
        </div>
        </div>
      </aside>

      {/* Main Search Results Stage */}
      <section className="results-stage space-y-4">
        <div className="results-heading"><h2>Archive results</h2><span>{loading ? 'Updating…' : `${total} records`}</span></div>
        {activeFilters.length > 0 && (
          <div className="active-filters" aria-label="Active filters">
            {activeFilters.map((filter, index) => (
              <button key={index} type="button" onClick={filter.clear} aria-label={`Remove filter ${filter.label}`}>
                {filter.label} <X size={13} />
              </button>
            ))}
          </div>
        )}

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-sm text-red-800">
            {error}
          </div>
        )}

        {!loading && !error && assets.length === 0 && (
          <div className="bg-white border border-slate-200 rounded-lg p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-900">
              {query || activeFilters.length ? 'No matching records' : 'No records in your index yet'}
            </p>
            <p className="text-xs text-slate-600 max-w-lg mx-auto leading-relaxed">
              {query || activeFilters.length ? 'Try a different search or clear your filters.' : storageMode === 'supabase'
                ? 'Connected to Supabase. Upload photos, videos, or documents to your Google Drive Dropzone and run watchUploadFolder in Apps Script (or add a record in the Ingest & Tests tab).'
                : 'Your local index is clean and empty. Add records in the Ingest & Tests tab, or configure SUPABASE_URL and SUPABASE_KEY in .env to sync Google Drive uploads.'}
            </p>
            {(query || activeFilters.length > 0) && <button type="button" className="reset-results" onClick={clearFilters}>Clear search and filters</button>}
          </div>
        )}

        {total > pageSize && <div className="flex items-center justify-between gap-3 text-sm">
          <button type="button" disabled={offset === 0 || loading} onClick={() => setOffset(Math.max(0, offset - pageSize))} className="border rounded px-3 py-2 disabled:opacity-40">Previous</button>
          <span>{offset + 1}–{Math.min(offset + pageSize, total)} of {total}</span>
          <button type="button" disabled={offset + pageSize >= total || loading} onClick={() => setOffset(offset + pageSize)} className="border rounded px-3 py-2 disabled:opacity-40">Next</button>
        </div>}
        {/* Asset Cards Grid */}
        <div className="archive-grid">
          {assets.map((asset) => {
            const showImage = Boolean(asset.thumbnail_url) && !brokenThumbs[asset.id];
            return (
              <article
                key={asset.id}
                className="archive-card bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col justify-between"
              >
                <div>
                  {/* Media Preview */}
                  <div className="relative aspect-[16/10] bg-slate-100 border-b border-slate-200 overflow-hidden">
                    {showImage ? (
                      <img
                        src={asset.thumbnail_url}
                        alt={asset.description || asset.original_name}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setBrokenThumbs((prev) => ({ ...prev, [asset.id]: true }))
                        }
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-slate-50">
                        {asset.type === 'video' ? (
                          <Film className="w-10 h-10 text-slate-400 mb-2" />
                        ) : asset.type === 'photo' ? (
                          <ImageIcon className="w-10 h-10 text-slate-400 mb-2" />
                        ) : (
                          <FileText className="w-10 h-10 text-slate-400 mb-2" />
                        )}
                        <p className="text-xs font-mono text-slate-700 break-all max-w-xs">
                          {asset.new_name || asset.original_name}
                        </p>
                        <p className="text-xs text-slate-500 mt-1">
                          {asset.type === 'document'
                            ? asset.doc_approved
                              ? `Approved Document (${asset.doc_version || 'v1.0'})`
                              : 'Unapproved Draft Document'
                            : 'Preview requires Google Drive login — click Open in Drive'}
                        </p>
                      </div>
                    )}

                    {/* Type & Keyframe Indicator Strip */}
                    <div className="absolute bottom-2 left-2 bg-slate-900/85 text-white text-[11px] font-mono px-2 py-1 rounded flex items-center gap-1.5">
                      {asset.type === 'photo' && <ImageIcon className="w-3 h-3" />}
                      {asset.type === 'video' && <Film className="w-3 h-3" />}
                      {asset.type === 'document' && <FileText className="w-3 h-3" />}
                      <span>
                        {asset.type === 'video' && asset.keyframes
                          ? `VIDEO · ${asset.keyframes.length} KEYFRAMES`
                          : asset.type.toUpperCase()}
                      </span>
                    </div>
                  </div>

                  {/* Metadata Body */}
                  <div className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-slate-900 truncate" title={asset.new_name}>
                          {asset.new_name}
                        </h3>
                        <p className="text-xs font-mono text-slate-500 truncate" title={asset.original_name}>
                          Orig: {asset.original_name}
                        </p>
                      </div>
                      {asset.needs_review && (
                        <span className="text-[11px] font-semibold text-amber-800 whitespace-nowrap shrink-0">
                          Needs Review
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                      <span className="font-mono tabular-nums text-slate-800">
                        {asset.date_taken.replace('T', ' ').slice(0, 19)} ({asset.date_source === 'exif' ? 'EXIF' : 'Upload date'})
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className={asset.photographer === 'UNKNOWN' ? 'font-semibold text-red-700' : 'text-slate-800'}>
                        {asset.photographer}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{asset.place || 'Location unknown'}</span>
                    </div>

                    <p className="text-xs text-slate-600 line-clamp-2">{asset.description}</p>

                    {asset.species_tags.length > 0 && (
                      <div className="text-xs text-slate-700">
                        <span className="font-medium text-slate-500">Species: </span>
                        {asset.species_tags.map((s, idx) => (
                          <span key={`${s.tag}-${idx}`}>
                            {idx > 0 && <span className="mx-1.5 text-slate-400">·</span>}
                            <span className={s.verified ? 'text-slate-900 font-medium' : 'text-amber-800 font-medium'}>
                              {s.tag}{' '}
                              <span className="font-mono text-[11px]">
                                ({Math.round(s.confidence * 100)}%{s.verified ? '' : ' unverified'})
                              </span>
                            </span>
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="text-xs text-slate-500">
                      {[asset.programme, asset.event].filter(Boolean).join(' · ') || 'No programme/event set'}
                    </div>
                  </div>
                </div>

                {/* Footer: Mandatory Usage Rights Badge + Open in Drive */}
                <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
                  <div>{renderRightsIndicator(asset)}</div>
                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSelectedAsset(asset)}
                      className="text-xs font-medium text-slate-700 hover:text-slate-900 underline cursor-pointer whitespace-nowrap"
                    >
                      Details
                    </button>
                    <a
                      href={asset.drive_link}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-teal-800 hover:text-teal-950 whitespace-nowrap"
                    >
                      Open in Drive
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Asset Metadata & Keyframe Inspection Modal */}
      {selectedAsset && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-lg max-w-2xl w-full max-h-[88vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 font-mono">
                  {selectedAsset.new_name}
                </h3>
                <p className="text-xs text-slate-500">
                  Original: {selectedAsset.original_name} · Drive ID: {selectedAsset.drive_file_id}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAsset(null)}
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                aria-label="Close details"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="text-slate-500">Date & Source</dt>
                <dd className="font-mono text-slate-900">
                  {selectedAsset.date_taken} ({selectedAsset.date_source})
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Photographer / Author</dt>
                <dd className="text-slate-900 font-medium">{selectedAsset.photographer}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Location & GPS</dt>
                <dd className="text-slate-900">
                  {selectedAsset.place || '—'}{' '}
                  {selectedAsset.gps && <span className="font-mono text-slate-500">({selectedAsset.gps})</span>}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Usage Rights</dt>
                <dd className="text-slate-900">{selectedAsset.usage_rights}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Programme / Event</dt>
                <dd className="text-slate-900">
                  {[selectedAsset.programme, selectedAsset.event].filter(Boolean).join(' · ') || '—'}
                </dd>
              </div>
            </dl>

            {selectedAsset.keyframes && selectedAsset.keyframes.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-200">
                <h4 className="text-xs font-semibold text-slate-900">
                  Extracted Video Keyframes ({selectedAsset.keyframes.length} frames)
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {selectedAsset.keyframes.map((kf) => (
                    <div key={kf.timestamp} className="border border-slate-200 rounded p-2 text-[11px] bg-slate-50">
                      <div className="font-mono font-semibold text-slate-900">{kf.timestamp}</div>
                      <div className="text-slate-600 mt-0.5">{kf.label}</div>
                      <div className="text-teal-800 mt-1">{kf.detected_tags.join(', ')}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selectedAsset.extracted_text && (
              <div className="space-y-1.5 pt-2 border-t border-slate-200">
                <h4 className="text-xs font-semibold text-slate-900">
                  Extracted Document Text ({selectedAsset.doc_approved ? 'Approved' : 'Unapproved Draft'})
                </h4>
                <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded p-3 leading-relaxed">
                  {selectedAsset.extracted_text}
                </p>
              </div>
            )}

            <div className="flex items-center justify-between gap-3 pt-2">
              {isAdmin && <button
                type="button"
                disabled={deleting}
                onClick={() => removeAssetFromIndex(selectedAsset.id)}
                className="px-3 py-2 text-xs font-semibold text-red-700 border border-red-200 bg-red-50 rounded-md hover:bg-red-100 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deleting ? 'Removing...' : 'Remove from Index'}
              </button>}

              <a
                href={selectedAsset.drive_link}
                target="_blank"
                rel="noreferrer"
                className="px-4 py-2 text-xs font-semibold bg-teal-700 text-white rounded-md hover:bg-teal-800 inline-flex items-center gap-1.5"
              >
                Open Original in Google Drive
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
