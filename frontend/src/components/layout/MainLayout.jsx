import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import Sidebar from './Sidebar';
import Topbar from './Topbar';

const MainLayout = ({ children, showSidebar = false, showTopbar = true }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  
  // Close mobile menu on link click
  useEffect(() => {
    if (window.innerWidth < 768) {
      setIsMenuOpen(false);
    }
  }, [location.pathname]);
  
  return (
    <div className="min-h-screen bg-background">
      {showTopbar && (
        <Topbar onMenuToggle={() => setIsMenuOpen(!isMenuOpen)} />
      )}
      
      {showSidebar && (
        <Sidebar isCollapsed={isCollapsed} onToggleCollapse={() => setIsCollapsed(!isCollapsed)} />
      )}
      
      <div className="flex flex-1 min-w-0">
        {showSidebar && (
          <div className="sidebar-bg absolute left-0 top-0 bottom-0 w-64 bg-[181818] shadow-2xl transform transition-transform ${
            isCollapsed ? 'translate-x-full' : 'transform-none'
          } md:translate-x-0">
          </div>
        )}
        
        <main className="flex-1 p-6 md:pl-64 ${
          isCollapsed ? 'pl-16' : 'pl-6'
        } transition-sidebar">
          {children}
        </main>
      </div>
    </div>
  );
};

export default MainLayout;
