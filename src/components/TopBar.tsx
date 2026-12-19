import { RefreshCw } from 'lucide-react';

export type ActiveTab = 'search' | 'facts' | 'review' | 'ingest' | 'setup';

interface TopBarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  reviewCount: number;
  storageMode: 'supabase' | 'local';
  onRefresh: () => void;
  metaError?: string;
}

export function TopBar({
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
    { id: 'review', label: reviewCount > 0 ? `Review Queue (${reviewCount})` : 'Review Queue' },
    { id: 'ingest', label: 'Ingest & Tests' },
    { id: 'setup', label: 'Setup & Scripts' },
  ];

  return (
    <div className="site-header">
      <header className="site-header-inner">
        <button type="button" className="site-brand" onClick={() => onSelectTab('search')}>
          <img src="/cws-logo.png" alt="" />
          <span><strong>Centre for Wildlife Studies</strong><small>CWS Finder</small></span>
        </button>
        <nav className="site-nav" aria-label="Primary navigation">
          {navItems.map(item => (
            <button key={item.id} type="button" onClick={() => onSelectTab(item.id)}
              aria-current={activeTab === item.id ? 'page' : undefined}
              className={activeTab === item.id ? 'active' : ''}>{item.label}</button>
          ))}
        </nav>
        <button type="button" onClick={onRefresh} className="refresh-button">
          <RefreshCw size={15} /> Refresh Index
        </button>
      </header>
      <div className="source-bar"><div>
        Index source <span className={metaError ? 'source-error' : ''}>
          {metaError || (storageMode === 'supabase' ? 'Supabase Live' : 'Local JSON')}
        </span>
      </div></div>
    </div>
  );
}
