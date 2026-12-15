import { useState } from 'react';
import Sidebar from './Sidebar';
import Topbar from './Topbar';

const MainLayout = ({ children, showSidebar = false, showTopbar = true }) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);

  return (
    <div className="min-h-screen bg-background">
      {showTopbar && <Topbar onMenuToggle={() => setIsMenuOpen(!isMenuOpen)} />}

      {isMenuOpen && showTopbar && (
        <div className="md:hidden border-b border-[var(--border)] bg-[var(--bg-card)] px-4 py-3 text-sm text-[var(--fc-muted)]">
          Menu is available on desktop sidebar for dashboard pages.
        </div>
      )}

      <div className="flex min-h-[calc(100vh-4rem)]">
        {showSidebar && (
          <Sidebar isCollapsed={isCollapsed} onToggleCollapse={() => setIsCollapsed(!isCollapsed)} />
        )}

        <main className="flex-1 p-6">
          {children}
        </main>
      </div>
    </div>
  );
};

export default MainLayout;
