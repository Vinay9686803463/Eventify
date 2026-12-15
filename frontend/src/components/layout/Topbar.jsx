import { Link, useNavigate } from 'react-router-dom';
import { Menu, LogOut, User } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

const Topbar = ({ onMenuToggle }) => {
  const navigate = useNavigate();
  const { user, logout } = useAuth();

  return (
    <header className="topbar bg-[#181818] border-b border-[#2a2a2a] shadow-sm">
      <div className="container mx-auto px-4 flex items-center justify-between h-16">
        <Link to="/" className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-[var(--ac)] to-[var(--accent-blue)] flex items-center justify-center text-white font-bold">
            E
          </div>
          <span className="text-xl font-bold tracking-tight">Eventify</span>
        </Link>

        <nav className="hidden md:flex items-center gap-8">
          <Link to="/explore" className="text-[var(--fc-muted)] hover:text-[var(--ac)] transition-colors">Explore</Link>
          <Link to="/" className="text-[var(--fc-muted)] hover:text-[var(--ac)] transition-colors">Home</Link>
          {user ? (
            <div className="flex items-center gap-4">
              <Link to="/attendee/profile" className="text-[var(--fc-muted)] hover:text-[var(--ac)] transition-colors" aria-label="Profile">
                <User className="w-5 h-5" />
              </Link>
              <button
                onClick={() => { logout(); navigate('/login'); }}
                className="inline-flex items-center gap-2 px-4 py-2 bg-transparent border border-[var(--border)] rounded-md text-sm hover:bg-[var(--bg-card)] transition-colors"
                type="button"
              >
                <LogOut className="w-4 h-4" />
                Logout
              </button>
            </div>
          ) : (
            <button
              onClick={() => navigate('/login')}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[var(--ac)] text-white rounded-md font-medium hover:opacity-90 transition-opacity"
              type="button"
            >
              <User className="w-4 h-4" />
              Login
            </button>
          )}
        </nav>

        <button
          onClick={onMenuToggle}
          className="md:hidden p-2 rounded-md hover:bg-[var(--bg-card)] transition-colors"
          aria-label="Open menu"
          type="button"
        >
          <Menu className="w-6 h-6" />
        </button>
      </div>
    </header>
  );
};

export default Topbar;
