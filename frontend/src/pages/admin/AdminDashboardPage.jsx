import { useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { Container } from '../../styles';
import { Home, Users, Calendar, Folder, Building, Settings, Shield } from 'lucide-react';

const AdminDashboard = () => {
  const { user, isLoading } = useAuth();
  
  if (!user) {
    window.localStorage.removeItem('token');
    return null;
  }
  
  if (user.role !== 'admin') {
    window.localStorage.removeItem('token');
    return null;
  }
  
  const [section, setSection] = useState('overview');
  
  return (
    <section className="min-h-screen bg-background">
      <Container max-w-7xl>
        <header className="flex items-center justify-between mb-8">
          <h1 className="text-3xl font-bold">Admin Panel</h1>
          
          <button onClick={() => window.localStorage.removeItem('token')} className="btn btn-ghost">
            Logout
          </button>
        </header>
        
        <div className="flex gap-2 rounded-md bg-[1e1e1e] p-1">
          <button
            key="overview"
            onClick={() => setSection('overview')}
            className="flex-1 py-2 px-2 rounded-md text-sm font-medium transition-colors admin-nav-item"
          >
            <Home className="w-4 h-4 mr-2" />Overview
          </button>
          <button
            key="users"
            onClick={() => setSection('users')}
            className="flex-1 py-2 px-2 rounded-md text-sm font-medium transition-colors admin-nav-item"
          >
            <Users className="w-4 h-4 mr-2" />Users
          </button>
          <button
            key="events"
            onClick={() => setSection('events')}
            className="flex-1 py-2 px-2 rounded-md text-sm font-medium transition-colors admin-nav-item"
          >
            <Calendar className="w-4 h-4 mr-2" />Events
          </button>
          <button
            key="categories"
            onClick={() => setSection('categories')}
            className="flex-1 py-2 px-2 rounded-md text-sm font-medium transition-colors admin-nav-item"
          >
            <Folder className="w-4 h-4 mr-2" />Categories
          </button>
          <button
            key="venues"
            onClick={() => setSection('venues')}
            className="flex-1 py-2 px-2 rounded-md text-sm font-medium transition-colors admin-nav-item"
          >
            <Building className="w-4 h-4 mr-2" />Venues
          </button>
          <button
            key="settings"
            onClick={() => setSection('settings')}
            className="flex-1 py-2 px-2 rounded-md text-sm font-medium transition-colors admin-nav-item"
          >
            <Settings className="w-4 h-4 mr-2" />Settings
          </button>
        </div>
        
        {/* Content sections */}
        {section === 'overview' && (
          <div className="py-12">
            <h2 className="text-3xl font-bold mb-6">Admin Overview</h2>
            <p className="text-[6b6375] mb-8">
              Welcome to the admin panel. Manage users, events, and platform settings.
            </p>
          </div>
        )}
        
        {section === 'users' && (
          <div className="py-12">
            <h2 className="text-3xl font-bold mb-6">User Management</h2>
            <p className="text-[6b6375] mb-6">
              Manage platform users and their roles.
            </p>
            <div className="bg-[1e1e1a] rounded-2xl p-6">
              <p className="text-[6b6375]">User management UI coming soon.</p>
            </div>
          </div>
        )}
        
        {section === 'events' && (
          <div className="py-12">
            <h2 className="text-3xl font-bold mb-6">Event Management</h2>
            <p className="text-[6b6375] mb-6">
              Manage all events on the platform.
            </p>
            <div className="bg-[1e1e1a] rounded-2xl p-6">
              <p className="text-[6b6375]">Event management UI coming soon.</p>
            </div>
          </div>
        )}
        
        {section === 'categories' && (
          <div className="py-12">
            <h2 className="text-3xl font-bold mb-6">Category Management</h2>
            <p className="text-[6b6375] mb-6">
              Manage event categories.
            </p>
            <div className="bg-[1e1e1a] rounded-2xl p-6">
              <p className="text-[6b6375]">Category management UI coming soon.</p>
            </div>
          </div>
        )}
        
        {section === 'venues' && (
          <div className="py-12">
            <h2 className="text-3xl font-bold mb-6">Venue Management</h2>
            <p className="text-[6b6375] mb-6">
              Manage event venues.
            </p>
            <div className="bg-[1e1e1a] rounded-2xl p-6">
              <p className="text-[6b6375]">Venue management UI coming soon.</p>
            </div>
          </div>
        )}
        
        {section === 'settings' && (
          <div className="py-12">
            <h2 className="text-3xl font-bold mb-6">Platform Settings</h2>
            <p className="text-[6b6375] mb-6">
              Configure platform-wide settings.
            </p>
            <div className="bg-[1e1e1a] rounded-2xl p-6">
              <p className="text-[6b6375]">Settings UI coming soon.</p>
            </div>
          </div>
        )}
      </Container>
    </section>
  );
};

export default AdminDashboard;