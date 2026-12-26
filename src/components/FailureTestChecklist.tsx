import { CheckCircle2, Play, XCircle } from 'lucide-react';
import { STAGE_6_TEST_PLAN } from '../data/setupArtifacts.ts';

export interface TestResultState {
  status: 'idle' | 'running' | 'pass' | 'fail';
  detail: string;
}

export function FailureTestChecklist({ testResults, runSingleFailureTest }: {
  testResults: Record<string, TestResultState>;
  runSingleFailureTest: (id: string) => Promise<void>;
}) {
  return <>
      {/* Section 2: Stage 6 Failure Test Suite */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-slate-900">Stage 6: Interactive Failure Test Checklist</h2>
          <p className="text-xs text-slate-600">
            Run read-only checks here. Run npm test for isolated safety and review checks.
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
  </>;
}
