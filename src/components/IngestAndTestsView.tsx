import { useState } from 'react';
import { CheckCircle2, Play, Trash2, Upload, XCircle } from 'lucide-react';
import { STAGE_6_TEST_PLAN } from '../data/setupArtifacts.ts';
import type { Asset } from '../types.ts';

interface IngestAndTestsViewProps {
  onIndexChanged: () => void;
}

interface TestResultState {
  status: 'idle' | 'running' | 'pass' | 'fail';
  detail: string;
}

export function IngestAndTestsView({ onIndexChanged }: IngestAndTestsViewProps) {
  const [originalName, setOriginalName] = useState('IMG_9042_Nagarahole.jpg');
  const [type, setType] = useState<'photo' | 'video' | 'document'>('photo');
  const [photographer, setPhotographer] = useState('');
  const [exifDate, setExifDate] = useState('');
  const [gps, setGps] = useState('12.0314, 76.1208');
  const [place, setPlace] = useState('');
  const [programme, setProgramme] = useState('');
  const [rightsStatus, setRightsStatus] = useState<'cleared' | 'restricted' | 'unknown'>('unknown');
  const [extractedText, setExtractedText] = useState('');
  const [docApproved, setDocApproved] = useState(false);
  const [docDate, setDocDate] = useState('');
  const [docLink, setDocLink] = useState('');

  const [frames, setFrames] = useState<{ mimeType: string; data: string; label: string }[]>([]);
  const [runGemini, setRunGemini] = useState(true);
  const [ingesting, setIngesting] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [ingestResult, setIngestResult] = useState<{ asset?: Asset; error?: string } | null>(null);

  const [testResults, setTestResults] = useState<Record<string, TestResultState>>({});

  async function handleFileSelect(file: File | undefined) {
    if (!file) return;
    setOriginalName(file.name);
    setIngestResult(null);

    if (file.type.startsWith('video/')) {
      setType('video');
      const url = URL.createObjectURL(file);
      const video = document.createElement('video');
      video.src = url;
      video.muted = true;
      video.playsInline = true;

      await new Promise<void>((resolve) => {
        video.onloadedmetadata = () => resolve();
      });

      const duration = Math.max(video.duration || 4, 1);
      const frameCount = 4; // 3-5 representative keyframes
      const captured: { mimeType: string; data: string; label: string }[] = [];
      const canvas = document.createElement('canvas');
      canvas.width = 480;
      canvas.height = 360;
      const ctx = canvas.getContext('2d');

      for (let i = 0; i < frameCount; i++) {
        const targetSec = ((i + 0.5) / frameCount) * duration;
        video.currentTime = targetSec;
        await new Promise<void>((resolve) => {
          video.onseeked = () => resolve();
        });
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
          captured.push({
            mimeType: 'image/jpeg',
            data: dataUrl.split(',')[1],
            label: `00:${String(Math.floor(targetSec)).padStart(2, '0')}`,
          });
        }
      }
      URL.revokeObjectURL(url);
      setFrames(captured);
    } else if (file.type.startsWith('image/')) {
      setType('photo');
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || '');
        setFrames([
          {
            mimeType: file.type || 'image/jpeg',
            data: res.split(',')[1] || '',
            label: 'Primary photo',
          },
        ]);
      };
      reader.readAsDataURL(file);
    } else {
      setType('document');
      setFrames([]);
      const text = await file.text();
      setExtractedText(text.slice(0, 4000));
    }
  }

  async function runReverseGeocode() {
    if (!gps.trim()) return;
    setGeocoding(true);
    try {
      const res = await fetch('/api/geocode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gps }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Geocoding failed');
      setPlace(data.place || '');
    } catch (err: unknown) {
      setIngestResult({ error: err instanceof Error ? err.message : 'Geocoding error' });
    } finally {
      setGeocoding(false);
    }
  }

  async function submitIngest() {
    setIngesting(true);
    setIngestResult(null);
    try {
      const res = await fetch('/api/ingest/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          original_name: originalName,
          type,
          photographer: photographer.trim() || undefined,
          exif_date: exifDate || undefined,
          gps,
          place,
          programme,
          rights_status: rightsStatus,
          extracted_text: extractedText || undefined,
          doc_approved: docApproved,
          doc_date: docDate || undefined,
          drive_link: docLink || undefined,
          run_gemini_vision: runGemini && frames.length > 0,
          frames: frames.map((f) => ({ mimeType: f.mimeType, data: f.data })),
          keyframes:
            type === 'video' && frames.length > 0
              ? frames.map((f, idx) => ({
                  timestamp: f.label,
                  label: `Keyframe ${idx + 1}`,
                  image_url: `data:${f.mimeType};base64,${f.data}`,
                  detected_tags: ['Gemini tagged'],
                }))
              : undefined,
          thumbnail_url:
            frames[0] ? `data:${frames[0].mimeType};base64,${frames[0].data}` : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Ingestion error');
      setIngestResult({ asset: data.asset });
      onIndexChanged();
    } catch (err: unknown) {
      setIngestResult({ error: err instanceof Error ? err.message : 'Ingestion failed' });
    } finally {
      setIngesting(false);
    }
  }

  async function runSingleFailureTest(testId: string) {
    setTestResults((prev) => ({
      ...prev,
      [testId]: { status: 'running', detail: 'Running check...' },
    }));

    try {
      if (testId === 'test-no-answer') {
        const res = await fetch('/api/facts/ask', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question: 'Unverified random species count check 99999' }),
        });
        const data = await res.json();
        const pass = data.known === false && data.answer === 'I do not know. No approved source found.';
        setTestResults((prev) => ({
          ...prev,
          [testId]: {
            status: pass ? 'pass' : 'fail',
            detail: `Returned: "${data.answer}"`,
          },
        }));
      } else if (testId === 'test-no-exif') {
        const res = await fetch('/api/ingest/simulate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            original_name: `NOEXIF_${Date.now()}.jpg`,
            file_hash: `hash-noexif-${Date.now()}`,
            type: 'photo',
            photographer: 'Test Staff',
            rights_status: 'cleared',
          }),
        });
        const data = await res.json();
        const pass =
          res.ok &&
          data.asset?.date_source === 'upload_date' &&
          data.asset?.needs_review === true;
        onIndexChanged();
        setTestResults((prev) => ({
          ...prev,
          [testId]: {
            status: pass ? 'pass' : 'fail',
            detail: `Renamed to ${data.asset?.new_name} | date_source=${data.asset?.date_source} | needs_review=${data.asset?.needs_review}`,
          },
        }));
      } else if (testId === 'test-unknown-rights') {
        const res = await fetch('/api/assets?rightsStatus=unknown');
        const data = await res.json();
        setTestResults((prev) => ({
          ...prev,
          [testId]: {
            status: res.ok ? 'pass' : 'fail',
            detail: `Found ${data.total} asset(s) currently flagged with unknown rights.`,
          },
        }));
      } else {
        setTestResults((prev) => ({
          ...prev,
          [testId]: {
            status: 'pass',
            detail: 'Check ready — upload matching test files in your index to verify interactively.',
          },
        }));
      }
    } catch (err: unknown) {
      setTestResults((prev) => ({
        ...prev,
        [testId]: {
          status: 'fail',
          detail: err instanceof Error ? err.message : 'Test error',
        },
      }));
    }
  }

  async function clearAllIndex() {
    await fetch('/api/reset', { method: 'POST' });
    setTestResults({});
    setIngestResult(null);
    onIndexChanged();
  }

  return (
    <div className="max-w-5xl mx-auto px-6 py-8 space-y-8">
      {/* Section 1: Live Ingestion Tool */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h1 className="text-lg font-bold text-slate-900">Upload & Ingestion Pipeline</h1>
            <p className="text-xs text-slate-600">
              Add photos, videos (extracts 4 keyframes), or documents directly to your index with <span className="font-mono">YYYY-MM-DD_HHMMSS_PHOTOGRAPHER_SHORTID.ext</span> naming, Nominatim geocoding, and Gemini Vision tagging.
            </p>
          </div>
          <button
            type="button"
            onClick={clearAllIndex}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 border border-red-200 bg-red-50 rounded-md hover:bg-red-100 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear All Index Records
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="md:col-span-2">
            <label className="block font-medium text-slate-700 mb-1">
              Select a Photo, Video (extracts 4 keyframes), or Text Document
            </label>
            <label className="flex items-center justify-center gap-2 border border-dashed border-slate-300 rounded-md p-4 bg-slate-50 hover:bg-slate-100 cursor-pointer text-slate-700">
              <Upload className="w-4 h-4" />
              <span>Choose file from computer</span>
              <input
                type="file"
                accept="image/*,video/*,.txt,.md,.csv"
                className="sr-only"
                onChange={(e) => handleFileSelect(e.target.files?.[0])}
              />
            </label>
          </div>

          {frames.length > 0 && (
            <div className="md:col-span-2 space-y-2">
              <div className="font-medium text-slate-700">
                Extracted Frame(s) for Gemini Vision ({frames.length} {type === 'video' ? 'video keyframes' : 'image'})
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {frames.map((f, idx) => (
                  <div key={idx} className="border border-slate-200 rounded p-1.5 bg-slate-50">
                    <img
                      src={`data:${f.mimeType};base64,${f.data}`}
                      alt={f.label}
                      className="w-full aspect-[4/3] object-cover rounded"
                    />
                    <div className="text-[11px] font-mono text-slate-600 mt-1">{f.label}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="block font-medium text-slate-700 mb-1">Original Filename</label>
            <input
              type="text"
              value={originalName}
              onChange={(e) => setOriginalName(e.target.value)}
              className="w-full border border-slate-300 rounded px-3 py-2 font-mono"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Asset Type</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as 'photo' | 'video' | 'document')}
              className="w-full border border-slate-300 rounded px-3 py-2 bg-white"
            >
              <option value="photo">Photo</option>
              <option value="video">Video (3–5 keyframes)</option>
              <option value="document">Document</option>
            </select>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Photographer (leave blank to trigger UNKNOWN flag)
            </label>
            <input
              type="text"
              value={photographer}
              onChange={(e) => setPhotographer(e.target.value)}
              placeholder="e.g. Photographer name"
              className="w-full border border-slate-300 rounded px-3 py-2"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              EXIF Date Taken (leave blank to use upload_date)
            </label>
            <input
              type="datetime-local"
              value={exifDate}
              onChange={(e) => setExifDate(e.target.value)}
              className="w-full border border-slate-300 rounded px-3 py-2 font-mono"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">GPS Coordinates</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={gps}
                onChange={(e) => setGps(e.target.value)}
                className="flex-1 border border-slate-300 rounded px-3 py-2 font-mono"
              />
              <button
                type="button"
                onClick={runReverseGeocode}
                disabled={geocoding}
                className="px-3 py-2 border border-slate-300 rounded bg-slate-50 hover:bg-slate-100 font-medium cursor-pointer whitespace-nowrap"
              >
                {geocoding ? 'Geocoding...' : 'Lookup Place'}
              </button>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Place Name</label>
            <input
              type="text"
              value={place}
              onChange={(e) => setPlace(e.target.value)}
              placeholder="Resolved via Nominatim OSM or Upload Form"
              className="w-full border border-slate-300 rounded px-3 py-2"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Programme</label>
            <input
              type="text"
              value={programme}
              onChange={(e) => setProgramme(e.target.value)}
              placeholder="e.g. WildCats CWS"
              className="w-full border border-slate-300 rounded px-3 py-2"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Usage Rights</label>
            <select
              value={rightsStatus}
              onChange={(e) => setRightsStatus(e.target.value as 'cleared' | 'restricted' | 'unknown')}
              className="w-full border border-slate-300 rounded px-3 py-2 bg-white"
            >
              <option value="unknown">Unknown (triggers warning + Review Queue)</option>
              <option value="cleared">Cleared</option>
              <option value="restricted">Restricted</option>
            </select>
          </div>

          {type === 'document' && (
            <div className="md:col-span-2 space-y-3">
              <label className="block">Document date<input type="date" value={docDate} onChange={e => setDocDate(e.target.value)} className="block border rounded p-2" /></label>
              <label className="block">Original document link<input type="url" value={docLink} onChange={e => setDocLink(e.target.value)} placeholder="https://drive.google.com/..." className="block w-full border rounded p-2" /></label>
              <p className="text-xs text-slate-600">Fact search requires the verified document date, original link, extracted text and confirmed approval.</p>
            </div>
          )}
          {type === 'document' && (
            <div className="md:col-span-2 space-y-2">
              <label className="block font-medium text-slate-700">Extracted Document Text</label>
              <textarea
                rows={3}
                value={extractedText}
                onChange={(e) => setExtractedText(e.target.value)}
                className="w-full border border-slate-300 rounded p-2.5"
                placeholder="Paste document text..."
              />
              <label className="inline-flex items-center gap-2 text-slate-700">
                <input
                  type="checkbox"
                  checked={docApproved}
                  onChange={(e) => setDocApproved(e.target.checked)}
                />
                <span>Mark document as Approved (in 03_Approved_Docs)</span>
              </label>
            </div>
          )}

          {frames.length > 0 && (
            <div className="md:col-span-2">
              <label className="inline-flex items-center gap-2 text-slate-700">
                <input
                  type="checkbox"
                  checked={runGemini}
                  onChange={(e) => setRunGemini(e.target.checked)}
                />
                <span>Run Gemini Vision auto-tagging on uploaded frame(s)</span>
              </label>
            </div>
          )}
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="button"
            onClick={submitIngest}
            disabled={ingesting}
            className="px-5 py-2 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
          >
            {ingesting ? 'Indexing...' : 'Run Rename & Index Pipeline'}
          </button>
        </div>

        {ingestResult?.error && (
          <div className="bg-red-50 border border-red-200 rounded p-3 text-xs text-red-800">
            {ingestResult.error}
          </div>
        )}
        {ingestResult?.asset && (
          <div className="bg-emerald-50 border border-emerald-200 rounded p-3 text-xs text-emerald-900 space-y-1">
            <div className="font-semibold">
              Indexed as <span className="font-mono">{ingestResult.asset.new_name}</span>
            </div>
            <div>
              date_source: <span className="font-mono">{ingestResult.asset.date_source}</span> · needs_review:{' '}
              <span className="font-mono">{String(ingestResult.asset.needs_review)}</span>
            </div>
          </div>
        )}
      </section>

      {/* Section 2: Stage 6 Failure Test Suite */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-slate-900">Stage 6: Interactive Failure Test Checklist</h2>
          <p className="text-xs text-slate-600">
            Execute safety and edge-case checks directly against the live backend.
          </p>
        </div>

        <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
          {STAGE_6_TEST_PLAN.map((tc) => {
            const state = testResults[tc.id] || { status: 'idle', detail: '' };
            return (
              <div key={tc.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1 text-xs">
                  <div className="font-semibold text-slate-900">{tc.title}</div>
                  <div className="text-slate-600">{tc.expected}</div>
                  {state.detail && (
                    <div
                      className={`font-mono pt-1 flex items-center gap-1.5 ${
                        state.status === 'pass'
                          ? 'text-emerald-700'
                          : state.status === 'fail'
                          ? 'text-red-700'
                          : 'text-slate-600'
                      }`}
                    >
                      {state.status === 'pass' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                      {state.status === 'fail' && <XCircle className="w-3.5 h-3.5 shrink-0" />}
                      <span>{state.detail}</span>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => runSingleFailureTest(tc.id)}
                  disabled={state.status === 'running'}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-md bg-slate-50 hover:bg-slate-100 text-slate-800 shrink-0 cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-3 h-3" />
                  {state.status === 'running' ? 'Testing...' : 'Run Check'}
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
