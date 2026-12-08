import { Link, useNavigate } from 'react-router-dom';
import { Logout } from 'lucide-react';

const Sidebar = ({ isCollapsed = false, onToggleCollapse }) => {
  const navigate = useNavigate();
  
  const menuItems = [
    { label: 'Dashboard', href: '/attendee', icon: 'Home' },
    { label: 'My Events', href: '/attendee/my-events', icon: 'Folder' },
    { label: 'My Tickets', href: '/attendee/my-tickets', icon: 'Ticket' },
    { label: 'Profile', href: '/attendee/profile', icon: 'User' },
  ];
  
  return (
    <aside
      className="sidebar bg-[181818] h-screen w-64 flex-shrink-0 transition-transform duration-300 ${
        isCollapsed ? 'w-20' : 'w-64'
      } border-r border-[2a2a2a]">
      <div className="flex h-16 items-center justify-between px-6">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[var(--ac)] to-[var(--accent-blue)] flex items-center justify-center">
            <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6l4 4m4-4v6l-4 4m-6-4l4-4m0 0L12 6m-4 4l4 4M6 12H2a2 2 0 01-2-2V6a2 2 0 012-2h4"/path>
            </svg>
          </div>
          <span className="text-sm font-medium hidden ${
            isCollapsed ? 'block' : 'hidden'
          } text-[var(--fc)]">Eventify</span>
        </div>
        
        <button
          onClick={onToggleCollapse}
          className="p-2 rounded-md hover:bg-[var(--bg-card)] transition-colors"
          aria-label="Toggle sidebar">
          <svg width="24" height="24" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="${
              isCollapsed 
                ? 'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h10a2 2 0 002-2v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6zM9 5V6a2 2 0 012-2h2a2 2 0 012 2v5m0 0l2-2m-2-2l2 2M7.835 4.697a2.25 2.25 0 002.83 0L15 9.366'
              : 'M15 19l6 6m-6-6l6-6m-6.614-3.386a2.25 2.25 0 012.83 0l1.182 5.817 7.228-1.887a2.25 2.25 0 01-.556 3.408l-7.235 1.887a2.25 2.25 0 01-.998-.045L9 15.308V5a2 2 0 012-2h2a2 2 0 012 2v5m0-5.003L15 2.003'}
            /></svg>
          </button>
      </div>
      
      <nav className="flex-1 p-4 space-y-2">
        {menuItems.map((item) => (
          <Link
            key={item.label}
            to={item.href}
            className={`flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
              navigate().includes(item.href) 
                ? 'bg-[var(--ac-soft)] text-[var(--ac)]' 
                : 'text-[var(--fc-muted)] hover:bg-[var(--bg-card)] hover:text-[var(--ac)]'
            }`}
            aria-current={navigate().includes(item.href) ? 'page' : 'false'}
          >
            <svg className="w-5 h-5 ${
              navigate().includes(item.href) ? 'text-[var(--ac)]' : 'text-[var(--fc-muted)]'
            }' />
            <span className="hidden ${
              isCollapsed ? 'block' : 'hidden'
            } ml-2 text-[var(--fc)]">{item.label}</span>
          </Link>
        ))}
      </nav>
      
      <div className="mt-8 pt-8 border-t border-[2a2a2a]">
        <button
          onClick={() => navigate('/login')}
          className="w-full py-2 px-3 text-sm text-[var(--fc-muted)] rounded-md hover:text-[var(--ac)] hover:bg-[var(--bg-card)] transition-colors">
          Login
        </button>
      </div>
    </aside>
  );
};

export default Sidebar;
