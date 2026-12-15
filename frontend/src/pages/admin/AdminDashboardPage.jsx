import { useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import Container from '../../components/ui/Container'
import { Home, Users, Calendar, Folder, Building, Settings } from 'lucide-react'

const AdminDashboard = () => {
  const { user } = useAuth()
  const [section, setSection] = useState('overview')

  const navItems = [
    { key: 'overview', label: 'Overview', icon: Home },
    { key: 'users', label: 'Users', icon: Users },
    { key: 'events', label: 'Events', icon: Calendar },
    { key: 'categories', label: 'Categories', icon: Folder },
    { key: 'venues', label: 'Venues', icon: Building },
    { key: 'settings', label: 'Settings', icon: Settings },
  ]

  return (
    <section className="min-h-[calc(100vh-64px)] py-10">
      <Container>
        <div className="mb-8">
          <p className="text-[var(--ac)] font-medium mb-2">Admin</p>
          <h1 className="text-3xl font-bold">Admin Panel</h1>
          <p className="text-[var(--fc-muted)] mt-2">Platform management for Eventify.</p>
        </div>

        <div className="flex flex-wrap gap-2 mb-8">
          {navItems.map((item) => (
            <button
              key={item.key}
              onClick={() => setSection(item.key)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm border transition-colors ${
                section === item.key
                  ? 'bg-[var(--ac-soft)] text-[var(--ac)] border-[var(--ac)]/30'
                  : 'bg-[var(--bg-card)] text-[var(--fc-muted)] border-[var(--border)] hover:text-[var(--fc)]'
              }`}
            >
              <item.icon className="w-4 h-4" />
              {item.label}
            </button>
          ))}
        </div>

        <div className="bg-[var(--bg-card)] border border-[var(--border)] rounded-2xl p-8">
          {section === 'overview' && (
            <div>
              <h2 className="text-xl font-semibold mb-2">Overview</h2>
              <p className="text-[var(--fc-muted)]">Welcome, {user?.full_name || user?.email || 'Admin'}. Use the tabs to manage the platform. Data will populate as backend admin endpoints are connected.</p>
            </div>
          )}
          {section === 'users' && (
            <div>
              <h2 className="text-xl font-semibold mb-2">Users</h2>
              <p className="text-[var(--fc-muted)]">User management UI will connect to admin endpoints when available.</p>
            </div>
          )}
          {section === 'events' && (
            <div>
              <h2 className="text-xl font-semibold mb-2">Events</h2>
              <p className="text-[var(--fc-muted)]">Event moderation and management will appear here.</p>
            </div>
          )}
          {section === 'categories' && (
            <div>
              <h2 className="text-xl font-semibold mb-2">Categories</h2>
              <p className="text-[var(--fc-muted)]">Category management will connect to the categories API.</p>
            </div>
          )}
          {section === 'venues' && (
            <div>
              <h2 className="text-xl font-semibold mb-2">Venues</h2>
              <p className="text-[var(--fc-muted)]">Venue management will connect to the venues API.</p>
            </div>
          )}
          {section === 'settings' && (
            <div>
              <h2 className="text-xl font-semibold mb-2">Settings</h2>
              <p className="text-[var(--fc-muted)]">Platform settings will be available here.</p>
            </div>
          )}
        </div>
      </Container>
    </section>
  )
}

export default AdminDashboard
