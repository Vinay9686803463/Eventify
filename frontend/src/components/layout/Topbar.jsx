import { Link, useNavigate } from 'react-router-dom';
import { 
  Menu, 
  Search, 
  User, 
  Logout,
  Sun, 
  Moon 
} from 'lucide-react';

const Topbar = ({ onMenuToggle }) => {
  const navigate = useNavigate();
  
  return (
    <header className="topbar bg-[181818] border-b border-[2a2a2a] shadow-sm">
      <div className="container flex items-center justify-between h-16">
        {/* Logo */}
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-[var(--ac)] to-[var(--accent-blue)] flex items-center justify-center">
            <svg width="24" height="24" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6l4 4m4-4v6l-4 4m-6-4l4-4m0 0L12 6m-4 4l4 4M6 12H2a2 2 0 01-2-2V6a2 2 0 012-2h4"/>
            </svg>
          </div>
          <span className="text-xl font-bold tracking-tight">Eventify</span>
        </div>
        
        {/* Desktop Nav */}
        <nav className="hidden ${
          window.innerWidth > 768 ? 'block' : 'none'
        } items-center gap-8">
          <Link to="/explore" className="text-[var(--fc-muted)] hover:text-[var(--ac)] transition-colors">Explore</Link>
          <Link to="/categories" className="text-[var(--fc-muted)] hover:text-[var(--ac)] transition-colors">Categories</Link>
          <Link to="/about" className="text-[var(--fc-muted)] hover:text-[var(--ac)] transition-colors">About</Link>
          
          {navigate().includes('/attendee') || navigate().includes('/organizer') || navigate().includes('/admin') ? (
            <>
              <Link to="/attendee/profile" className="relative text-[var(--fc-muted)] hover:text-[var(--ac)] transition-colors">
                <User className="w-5 h-5" />
                <span className="absolute -top-1 right-1 w-2 h-2 rounded-full bg-[var(--ac)]"></span>
              </Link>
              <button
                onClick={() => navigate('/login')}
                className="ml-4 hidden sm:inline-block px-4 py-2 bg-transparent border border-[var(--border)] rounded-md text-sm hover:bg-[var(--bg-card)] transition-colors">
                <Logout className="w-4 h-4 mr-1" />Logout
              </button>
            </>
          ) : (
            <button
              onClick={() => navigate('/login')}
              className="px-4 py-2 bg-[var(--ac-gradient)] text-white rounded-md font-medium hover:opacity-90 transition-opacity">
                <User className="w-4 h-4 mr-1" />Login
              </button>
            </>
          )}
        </nav>
        
        {/* Mobile Menu Button */}
        <button
          onClick={onMenuToggle}
          className="md:hidden p-2 rounded-md hover:bg-[var(--bg-card)] transition-colors"
          aria-label="Open menu">
          <Menu className="w-6 h-6" />
        </button>
      </div>
    </header>
  );
};

export default Topbar;
