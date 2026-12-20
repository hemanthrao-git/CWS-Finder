import { AuthGate, type Role } from './auth.tsx';
import { useEffect, useState } from 'react';
import { TopBar, type ActiveTab } from './components/TopBar.tsx';
import { SearchWorkspace } from './components/SearchWorkspace.tsx';
import { FactAnswersView } from './components/FactAnswersView.tsx';
import { ReviewQueueView } from './components/ReviewQueueView.tsx';
import { IngestAndTestsView } from './components/IngestAndTestsView.tsx';
import { SetupScriptsView } from './components/SetupScriptsView.tsx';

export default function App() {
  return <AuthGate>{(role, signOut) => <Workspace role={role} signOut={signOut} />}</AuthGate>;
}

function Workspace({ role, signOut }: { role: Role; signOut: () => void }) {
  const [activeTab, setActiveTab] = useState<ActiveTab>('search');
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [reviewCount, setReviewCount] = useState(0);
  const [storageMode, setStorageMode] = useState<'supabase' | 'local'>('local');
  const [metaError, setMetaError] = useState('');

  useEffect(() => {
    let active = true;
    async function fetchCounts() {
      try {
        const res = await fetch('/api/meta');
        const data = await res.json();
        if (!res.ok) {
          if (active) setMetaError(data.error || 'Failed to connect to index');
          return;
        }
        if (active) {
          setMetaError('');
          setReviewCount((data.needs_review_count || 0) + (data.open_reports_count || 0));
          if (data.storage_mode === 'supabase' || data.storage_mode === 'local') {
            setStorageMode(data.storage_mode);
          }
        }
      } catch {
        // Non-blocking
      }
    }
    fetchCounts();
    return () => {
      active = false;
    };
  }, [refreshTrigger]);

  function handleIndexChanged() {
    setRefreshTrigger((n) => n + 1);
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <TopBar
        role={role}
        signOut={signOut}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        reviewCount={reviewCount}
        storageMode={storageMode}
        onRefresh={handleIndexChanged}
        metaError={metaError}
      />

      <main className="flex-1">
        {activeTab === 'search' && (
          <SearchWorkspace
            isAdmin={role === 'admin'}
            refreshTrigger={refreshTrigger}
            storageMode={storageMode}
            onIndexChanged={handleIndexChanged}
          />
        )}
        {activeTab === 'facts' && (
          <FactAnswersView isAdmin={role === 'admin'} onReportSubmitted={handleIndexChanged} />
        )}
        {role === 'admin' && activeTab === 'review' && (
          <ReviewQueueView onUpdated={handleIndexChanged} />
        )}
        {role === 'admin' && activeTab === 'ingest' && (
          <IngestAndTestsView onIndexChanged={handleIndexChanged} />
        )}
        {role === 'admin' && activeTab === 'setup' && <SetupScriptsView />}
      </main>
    </div>
  );
}
