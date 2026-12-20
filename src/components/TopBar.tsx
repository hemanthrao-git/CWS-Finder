import type { Role } from '../auth.tsx';
import { RefreshCw } from 'lucide-react';

export type ActiveTab = 'search' | 'facts' | 'review' | 'ingest' | 'setup';

interface TopBarProps {
  role: Role;
  signOut: () => void;
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  reviewCount: number;
  storageMode: 'supabase' | 'local';
  onRefresh: () => void;
  metaError?: string;
}

export function TopBar({
  role,
  signOut,
  activeTab,
  onSelectTab,
  reviewCount,
  storageMode,
  onRefresh,
  metaError,
}: TopBarProps) {
  const navItems: { id: ActiveTab; label: string }[] = [
    { id: 'search', label: 'Search' },
    { id: 'facts', label: 'Fact Answers' },
    ...(role === 'admin' ? [
    { id: 'review', label: reviewCount > 0 ? `Review Queue (${reviewCount})` : 'Review Queue' },
    { id: 'ingest', label: 'Ingest & Tests' },
    { id: 'setup', label: 'Setup & Scripts' },
    ] as { id: ActiveTab; label: string }[] : []),
  ];

  return (
    <div className="site-header">
      <header className="site-header-inner">
        <button type="button" className="site-brand" onClick={() => onSelectTab('search')}>
          <img src="/cws-logo.png" alt="" />
          <span><strong>Centre for Wildlife Studies</strong>
            <small className="brand-subtitle">CWS Finder <span className="account-role">{role === 'admin' ? 'CWS Administrator' : 'CWS User'}</span></small>
          </span>
        </button>
        <nav className="site-nav" aria-label="Primary navigation">
          {navItems.map(item => (
            <button key={item.id} type="button" onClick={() => onSelectTab(item.id)}
              aria-current={activeTab === item.id ? 'page' : undefined}
              className={activeTab === item.id ? 'active' : ''}>{item.label}</button>
          ))}
        </nav>
        <div className="header-account">
          <div className="flex items-center gap-3">
            <button type="button" onClick={onRefresh} className="refresh-button">
              <RefreshCw size={15} /> Refresh Index
            </button>
            <button type="button" onClick={signOut} className="text-sm font-semibold text-teal-800">Sign out</button>
          </div>
        </div>
      </header>
      <div className="source-bar"><div>
        {metaError ? <span className="source-error" role="status">Search filters are temporarily unavailable. Try Refresh Index.</span> :
          <>Index source <span>{storageMode === 'supabase' ? 'Supabase Live' : 'Local JSON'}</span></>}
      </div></div>
    </div>
  );
}
