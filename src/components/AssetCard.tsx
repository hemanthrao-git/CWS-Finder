import { AlertTriangle, CheckCircle2, ExternalLink, FileText, Film, Image as ImageIcon } from 'lucide-react';
import type { Asset } from '../types.ts';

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


export function AssetCard({ asset, broken, onBroken, onSelect }: {
  asset: Asset; broken: boolean; onBroken: () => void; onSelect: () => void;
}) {
    const showImage = Boolean(asset.thumbnail_url) && !broken;
    return (
      <article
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
                  onBroken()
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
              onClick={() => onSelect()}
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
}
