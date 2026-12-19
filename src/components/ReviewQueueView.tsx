import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ExternalLink, Flag } from 'lucide-react';
import type { Asset, FactReport, RightsStatus } from '../types.ts';

interface ReviewQueueViewProps {
  onUpdated: () => void;
}

export function ReviewQueueView({ onUpdated }: ReviewQueueViewProps) {
  const [flaggedAssets, setFlaggedAssets] = useState<Asset[]>([]);
  const [reports, setReports] = useState<FactReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [edits, setEdits] = useState<
    Record<string, { photographer: string; rights_status: RightsStatus; usage_rights: string }>
  >({});

  async function loadQueue() {
    setLoading(true);
    try {
      const [assetsRes, reportsRes] = await Promise.all([
        fetch('/api/assets?needsReview=true'),
        fetch('/api/reports'),
      ]);
      const assetsData = await assetsRes.json();
      const reportsData = await reportsRes.json();
      const list: Asset[] = assetsData.assets || [];
      setFlaggedAssets(list);
      setReports(reportsData.reports || []);

      const initialEdits: Record<
        string,
        { photographer: string; rights_status: RightsStatus; usage_rights: string }
      > = {};
      for (const a of list) {
        initialEdits[a.id] = {
          photographer: a.photographer,
          rights_status: a.rights_status,
          usage_rights: a.usage_rights,
        };
      }
      setEdits(initialEdits);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadQueue();
  }, []);

  async function resolveAsset(asset: Asset) {
    const patch = edits[asset.id] || {
      photographer: asset.photographer,
      rights_status: asset.rights_status,
      usage_rights: asset.usage_rights,
    };
    await fetch(`/api/review/${asset.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        photographer: patch.photographer,
        rights_status: patch.rights_status,
        usage_rights: patch.usage_rights,
        species_tags: asset.species_tags.map((t) => ({ ...t, verified: true })),
        resolve: true,
      }),
    });
    await loadQueue();
    onUpdated();
  }

  async function toggleReportStatus(report: FactReport) {
    const next = report.status === 'open' ? 'resolved' : 'open';
    await fetch(`/api/reports/${report.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: next }),
    });
    await loadQueue();
    onUpdated();
  }

  return (
    <div className="max-w-5xl mx-auto px-6 py-8 space-y-8">
      <div className="space-y-1">
        <h1 className="text-xl font-bold text-slate-900">Human Review Queue</h1>
        <p className="text-sm text-slate-600">
          Resolve missing photographer credits, verify low-confidence AI species tags, clear unknown usage rights, and audit flagged fact answers.
        </p>
      </div>

      {/* Section 1: Flagged Media & Docs */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">
          Flagged Assets ({flaggedAssets.length})
        </h2>

        {loading ? (
          <div className="bg-white border border-slate-200 rounded-lg p-6 text-xs text-slate-500">
            Loading flagged items...
          </div>
        ) : flaggedAssets.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-lg p-6 text-xs text-slate-600 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
            <span>No assets currently waiting for human review.</span>
          </div>
        ) : (
          <div className="space-y-4">
            {flaggedAssets.map((asset) => {
              const draft = edits[asset.id] || {
                photographer: asset.photographer,
                rights_status: asset.rights_status,
                usage_rights: asset.usage_rights,
              };
              return (
                <div
                  key={asset.id}
                  className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-1 md:grid-cols-[180px_1fr] gap-4"
                >
                  <div className="aspect-[4/3] bg-slate-100 rounded border border-slate-200 overflow-hidden flex items-center justify-center">
                    {asset.thumbnail_url ? (
                      <img
                        src={asset.thumbnail_url}
                        alt={asset.original_name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-xs font-mono text-slate-500 px-2 text-center break-all">
                        {asset.original_name}
                      </span>
                    )}
                  </div>

                  <div className="space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold font-mono text-slate-900">
                          {asset.new_name}
                        </div>
                        <div className="text-xs text-slate-500">
                          Original: {asset.original_name} · {asset.date_taken.slice(0, 10)} ({asset.date_source})
                        </div>
                      </div>
                      <a
                        href={asset.drive_link}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-teal-800 hover:text-teal-950"
                      >
                        Open in Drive <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>

                    {asset.review_reasons.length > 0 && (
                      <div className="bg-amber-50 border border-amber-200 rounded p-2.5 space-y-1">
                        {asset.review_reasons.map((reason) => (
                          <div key={reason} className="flex items-center gap-1.5 text-xs text-amber-900">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>{reason}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Photographer
                        </label>
                        <input
                          type="text"
                          value={draft.photographer}
                          onChange={(e) =>
                            setEdits((prev) => ({
                              ...prev,
                              [asset.id]: { ...draft, photographer: e.target.value },
                            }))
                          }
                          className="w-full border border-slate-300 rounded px-2.5 py-1.5"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Rights Status
                        </label>
                        <select
                          value={draft.rights_status}
                          onChange={(e) =>
                            setEdits((prev) => ({
                              ...prev,
                              [asset.id]: {
                                ...draft,
                                rights_status: e.target.value as RightsStatus,
                              },
                            }))
                          }
                          className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white"
                        >
                          <option value="cleared">Cleared</option>
                          <option value="restricted">Restricted</option>
                          <option value="unknown">Unknown</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Rights Summary
                        </label>
                        <input
                          type="text"
                          value={draft.usage_rights}
                          onChange={(e) =>
                            setEdits((prev) => ({
                              ...prev,
                              [asset.id]: { ...draft, usage_rights: e.target.value },
                            }))
                          }
                          className="w-full border border-slate-300 rounded px-2.5 py-1.5"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => resolveAsset(asset)}
                        className="px-4 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 cursor-pointer"
                      >
                        Verify Tags & Resolve Review
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 2: Flagged Fact Answers */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">
          Flagged Fact Answers ({reports.filter((r) => r.status === 'open').length} open)
        </h2>

        <div className="space-y-3">
          {reports.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg p-6 text-xs text-slate-600 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              <span>No fact answers have been flagged yet.</span>
            </div>
          ) : (
            reports.map((rep) => (
              <div
                key={rep.id}
                className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center gap-2">
                    <Flag className="w-3.5 h-3.5 text-red-700 shrink-0" />
                    <span className="font-semibold text-slate-900">{rep.query}</span>
                    <span
                      className={`font-mono ${
                        rep.status === 'open' ? 'text-red-700 font-semibold' : 'text-emerald-700'
                      }`}
                    >
                      [{rep.status.toUpperCase()}]
                    </span>
                  </div>
                  <p className="text-slate-700">Answer: {rep.answer}</p>
                  <p className="text-slate-600">
                    Issue reported: <span className="font-medium text-slate-900">{rep.reason}</span>
                  </p>
                  <p className="text-slate-500 font-mono">
                    Sources: {rep.source_names.join(', ') || 'None'} · By {rep.reported_by}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => toggleReportStatus(rep)}
                  className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-md text-slate-800 hover:bg-slate-100 shrink-0 cursor-pointer whitespace-nowrap"
                >
                  {rep.status === 'open' ? 'Mark Resolved' : 'Reopen'}
                </button>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
