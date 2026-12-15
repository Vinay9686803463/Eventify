import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Home, Folder, Ticket, User, LogOut, ChevronLeft, ChevronRight } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

const iconMap = { Home, Folder, Ticket, User };

const Sidebar = ({ isCollapsed = false, onToggleCollapse }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { logout } = useAuth();

  const menuItems = [
    { label: 'Dashboard', href: '/attendee', icon: 'Home' },
    { label: 'My Events', href: '/attendee/my-events', icon: 'Folder' },
    { label: 'My Tickets', href: '/attendee/my-tickets', icon: 'Ticket' },
    { label: 'Profile', href: '/attendee/profile', icon: 'User' },
  ];

  return (
    <aside className={`sidebar bg-[#181818] h-full ${isCollapsed ? 'w-20' : 'w-64'} flex-shrink-0 transition-all duration-300 border-r border-[#2a2a2a]`}>
      <div className="flex h-16 items-center justify-between px-4">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[var(--ac)] to-[var(--accent-blue)] flex items-center justify-center text-white font-bold text-sm">
            E
          </div>
          {!isCollapsed && <span className="text-sm font-medium text-[var(--fc)]">Eventify</span>}
        </div>

        <button
          onClick={onToggleCollapse}
          className="p-2 rounded-md hover:bg-[var(--bg-card)] transition-colors"
          aria-label="Toggle sidebar"
          type="button"
        >
          {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      <nav className="flex-1 p-4 space-y-2">
        {menuItems.map((item) => {
          const Icon = iconMap[item.icon] || Home;
          const active = location.pathname === item.href;
          return (
            <Link
              key={item.label}
              to={item.href}
              className={`flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                active
                  ? 'bg-[var(--ac-soft)] text-[var(--ac)]'
                  : 'text-[var(--fc-muted)] hover:bg-[var(--bg-card)] hover:text-[var(--ac)]'
              }`}
              aria-current={active ? 'page' : undefined}
            >
              <Icon className={`w-5 h-5 ${active ? 'text-[var(--ac)]' : 'text-[var(--fc-muted)]'}`} />
              {!isCollapsed && <span>{item.label}</span>}
            </Link>
          );
        })}
      </nav>

      <div className="mt-auto p-4 border-t border-[#2a2a2a]">
        <button
          onClick={() => { logout(); navigate('/login'); }}
          className="w-full inline-flex items-center gap-2 py-2 px-3 text-sm text-[var(--fc-muted)] rounded-md hover:text-[var(--ac)] hover:bg-[var(--bg-card)] transition-colors"
          type="button"
        >
          <LogOut className="w-4 h-4" />
          {!isCollapsed && <span>Logout</span>}
        </button>
      </div>
    </aside>
  );
};

export default Sidebar;
