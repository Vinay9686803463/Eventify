import { useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { Container } from '../../styles';
import { 
  Home, 
  Users, 
  Folder, 
  Calendar,
  Building,
  Settings,
  Shield,
  Logout,
  Loader2,
  AlertCircle,
  TrendingUp,
  DollarSign
} from 'lucide-react';

const AdminDashboard = () => {
  const { user, isLoading } = useAuth();
  const navigate = useNavigate();
  
  if (!user || user.role !== 'admin') {
    navigate('/explore');
    return null;
  }
  
  const [section, setSection] = useState('overview');
  
  // Admin-specific navigation
  const adminNavItems = [
    { key: 'overview', label: 'Overview', icon: Home },
    { key: 'users', label: 'Users', icon: Users },
    { key: 'events', label: 'Events', icon: Calendar },
    { key: 'categories', label: 'Categories', icon: Folder },
    { key: 'venues', label: 'Venues', icon: Building },
    { key: 'settings', label: 'Settings', icon: Settings },
  ];
  
  return (
    <section className="min-h-screen bg-background">
      <Container max-w-7xl>
        <header className="flex items-center justify-between mb-8">
          <h1 className="text-3xl font-bold">Admin Panel</h1>
          
          <BtnGhost onClick={logout} className="flex items-center gap-2">
            <Logout className="w-4 h-4" />Logout
          </BtnGhost>
        </header>
        
        {/* Navigation */}
        <div className="flex gap-2 rounded-md bg-[var(--bg-card)] p-1">
          {adminNavItems.map((item) => (
            <button
              key={item.key}
              onClick={() => setSection(item.key)}
              className={`flex-1 py-2 px-2 rounded-md text-sm font-medium transition-colors ${
                section === item.key 
                  ? 'bg-[var(--ac-soft)] text-[var(--ac)]' 
                  : 'text-[var(--fc-muted)] hover:bg-[var(--bg-card)] hover:text-[var(--ac)]'}
              }>
                <item.icon className="w-4 h-4 mr-2" />
                {item.label}
              </button>
            </button>
          ))}
        </div>
        
        {/* Content sections */}
        {section === 'overview' && (
          <div className="py-12">
            <h2 className="text-3xl font-bold mb-6">Admin Overview</h2>
            <p className="text-[var(--fc-muted)] mb-8">
              Welcome to the admin panel. Manage users, events, and platform settings.
            </p>
            {/* Admin stats cards would go here */}
          </div>
        )}
        
        {section === 'users' && (
          <div className="py-12">
            <h2 className="text-3xl font-bold mb-6">User Management</h2>
            <p className="text-[var(--fc-muted)] mb-6">
              Manage platform users and their roles.
            </p>
            
            <div className="bg-[var(--bg-card)] rounded-2xl p-6">
              <div className="text-center mb-6">
                <Users className="w-8 h-8 text-[var(--ac)] mx-auto mb-2" />
                <h3 className="text-xl font-bold">User List</h3>
              </div>
              
              <div className="overflow-x-auto">
                <table className="w-full min-w-full bg-[var(--bg-card)] rounded-xl">
                  <thead>
                    <tr className="border-b border-[var(--border)]">
                      <th className="p-3 text-left text-[var(--fc-muted)]">Name</th>
                      <th className="p-3 text-left text-[var(--fc-muted)]">Email</th>
                      <th className="p-3 text-left text-[var(--fc-muted)]">Role</th>
                      <th className="p-3 text-left text-[var(--fc-muted)]">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-[var(--border)]">
                      <td className="p-3">John Doe</td>
                      <td className="p-3">john@example.com</td>
                      <td className="p-3">admin</td>
                      <td className="p-3">
                        <BtnGhost size="sm">Edit</BtnGhost>
                        <BtnGhost size="sm" variant="destructive">Delete</BtnGhost>
                      </td>
                    </tr>
                    <tr className="border-b border-[var(--border)]">
                      <td className="p-3">Jane Smith</td>
                      <td className="p-3">jane@example.com</td>
                      <td className="p-3">organizer</td>
                      <td className="p-3">
                        <BtnGhost size="sm">Edit</BtnGhost>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
        
        {section === 'events' && (
          <div className="py-12">
            <h2 className="text-3xl font-bold mb-6">Event Management</h2>
            <p className="text-[var(--fc-muted)] mb-6">
              Manage all events on the platform.
            </p>
            {/* Event management UI */}
            <div className="bg-[var(--bg-card)] rounded-2xl p-6">
              <p className="text-[var(--fc-muted)]">Event management UI coming soon.</p>
            </div>
          </div>
        )}
        
        {section === 'categories' && (
          <div className="py-12">
            <h2 className="text-3xl font-bold mb-6">Category Management</h2>
            <p className="text-[var(--fc-muted)] mb-6">
              Manage event categories.
            </p>
            {/* Category CRUD UI */}
            <div className="bg-[var(--bg-card)] rounded-2xl p-6">
              <p className="text-[var(--fc-muted)]">Category management UI coming soon.</p>
            </div>
          </div>
        )}
        
        {section === 'venues' && (
          <div className="py-12">
            <h2 className="text-3xl font-bold mb-6">Venue Management</h2>
            <p className="text-[var(--fc-muted)] mb-6">
              Manage event venues.
            </p>
            {/* Venue CRUD UI */}
            <div className="bg-[var(--bg-card)] rounded-2xl p-6">
              <p className="text-[var(--fc-muted)]">Venue management UI coming soon.</p>
            </div>
          </div>
        )}
        
        {section === 'settings' && (
          <div className="py-12">
            <h2 className="text-3xl font-bold mb-6">Platform Settings</h2>
            <p className="text-[var(--fc-muted)] mb-6">
              Configure platform-wide settings.
            </p>
            {/* Settings UI */}
            <div className="bg-[var(--bg-card)] rounded-2xl p-6">
              <p className="text-[var(--fc-muted)]">Settings UI coming soon.</p>
            </div>
          </div>
        )}
      </Container>
    </section>
  );
};

export default AdminDashboard;
