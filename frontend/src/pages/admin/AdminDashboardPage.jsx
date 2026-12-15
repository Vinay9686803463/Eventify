import { useEffect, useMemo, useState } from 'react'
import {
  BarChart3,
  Building,
  Calendar,
  CreditCard,
  Folder,
  Home,
  Settings,
  Shield,
  Users,
} from 'lucide-react'
import DashboardLayout from '../../components/layout/DashboardLayout'
import { adminApi, categoriesApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { formatEventDate, getEventLocation, normalizeList } from '../../utils/eventUtils'

const NAV = [
  { key: 'overview', label: 'Overview', icon: Home },
  { key: 'users', label: 'User Management', icon: Users },
  { key: 'organizers', label: 'Organizers', icon: Shield },
  { key: 'events', label: 'Event Moderation', icon: Calendar },
  { key: 'categories', label: 'Categories', icon: Folder },
  { key: 'bookings', label: 'Bookings', icon: CreditCard },
  { key: 'reports', label: 'Reports', icon: BarChart3 },
  { key: 'settings', label: 'Settings', icon: Settings },
]

function StatCard({ icon: Icon, label, value, meta, tone }) {
  return (
    <div className="db-stat-card">
      <div className="db-stat-top">
        <div className="db-stat-label">{label}</div>
        <div className={`db-stat-icon ${tone || ''}`}><Icon size={20} /></div>
      </div>
      <div className="db-stat-value">{value}</div>
      {meta && <div className="db-stat-meta">{meta}</div>}
    </div>
  )
}

function Empty({ icon: Icon, title, text }) {
  return (
    <div className="db-empty">
      <div className="db-empty-icon"><Icon size={24} /></div>
      <h3 className="db-empty-title">{title}</h3>
      <p className="db-empty-text">{text}</p>
    </div>
  )
}

export default function AdminDashboard() {
  const { user } = useAuth()
  const [section, setSection] = useState('overview')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [events, setEvents] = useState([])
  const [categories, setCategories] = useState([])
  const [venues, setVenues] = useState([])

  useEffect(() => {
    let mounted = true
    async function load() {
      setLoading(true)
      setError('')
      try {
        const [evRes, catRes, venueRes] = await Promise.allSettled([
          adminApi.events({ page_size: 50 }),
          categoriesApi.list(),
          adminApi.venues(),
        ])
        if (!mounted) return
        if (evRes.status === 'fulfilled') setEvents(normalizeList(evRes.value?.data))
        if (catRes.status === 'fulfilled') setCategories(normalizeList(catRes.value?.data))
        if (venueRes.status === 'fulfilled') setVenues(normalizeList(venueRes.value?.data))
        const failed = [evRes, catRes, venueRes].filter(r => r.status === 'rejected').length
        if (failed === 3) setError('Could not load admin data. Check backend connection and migrations.')
        else if (failed > 0) setError('Some admin data could not be loaded. Showing available information.')
      } finally {
        if (mounted) setLoading(false)
      }
    }
    load()
    return () => { mounted = false }
  }, [])

  const stats = useMemo(() => ({
    events: events.length,
    categories: categories.length,
    venues: venues.length,
  }), [events, categories, venues])

  const navItems = NAV.map((item) => ({ ...item, active: section === item.key, onClick: () => setSection(item.key) }))

  return (
    <DashboardLayout
      title={section === 'overview' ? 'Admin dashboard' : NAV.find(n => n.key === section)?.label}
      subtitle={section === 'overview' ? `Welcome, ${user?.full_name || 'Admin'}. Monitor and manage the Eventify platform.` : 'Platform administration.'}
      navItems={navItems}
    >
      {error && <div className="db-notice warn">{error}</div>}

      {section === 'overview' && (
        <>
          <div className="db-stats-grid">
            <StatCard icon={Calendar} label="Events" value={loading ? '—' : stats.events} meta="Total events (current page/API)" />
            <StatCard icon={Folder} label="Categories" value={loading ? '—' : stats.categories} meta="Active categories" tone="green" />
            <StatCard icon={Building} label="Venues" value={loading ? '—' : stats.venues} meta="Registered venues" tone="amber" />
            <StatCard icon={Users} label="Users" value="—" meta="User admin endpoint not connected" tone="blue" />
          </div>
          <div className="db-panel">
            <div className="db-panel-header">
              <div><h2 className="db-panel-title">Recent events</h2><p className="db-panel-subtitle">Latest events on the platform.</p></div>
              <button className="db-btn db-btn-ghost db-btn-sm" onClick={() => setSection('events')}>View all</button>
            </div>
            <div className="db-panel-body">
              {loading ? <div className="db-skeleton" style={{ height: 140 }} /> : events.length === 0 ? (
                <Empty icon={Calendar} title="No events found" text="Events will appear here once they are created." />
              ) : (
                <div className="db-table-wrap">
                  <table className="db-table">
                    <thead><tr><th>Event</th><th>Date</th><th>Location</th><th>Status</th></tr></thead>
                    <tbody>
                      {events.slice(0, 8).map((ev) => (
                        <tr key={ev.id}>
                          <td className="db-table-primary">{ev.title}</td>
                          <td>{formatEventDate(ev.start_time || ev.start_datetime || ev.start_date)}</td>
                          <td className="db-table-muted">{getEventLocation(ev)}</td>
                          <td><span className={`db-badge ${ev.status === 'published' ? 'green' : ev.status === 'cancelled' ? 'red' : 'gray'}`}>{ev.status || 'draft'}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {section === 'users' && (
        <div className="db-panel"><div className="db-panel-header"><div><h2 className="db-panel-title">User management</h2><p className="db-panel-subtitle">Manage platform users.</p></div></div>
          <div className="db-panel-body"><Empty icon={Users} title="User management not connected" text="A dedicated admin users endpoint is not available in the current backend. Add an admin users API to enable listing and role management here." /></div></div>
      )}

      {section === 'organizers' && (
        <div className="db-panel"><div className="db-panel-header"><div><h2 className="db-panel-title">Organizers</h2><p className="db-panel-subtitle">Organizer accounts and profiles.</p></div></div>
          <div className="db-panel-body"><Empty icon={Shield} title="Organizer management" text="Organizer profiles are supported by the schema/migrations. An admin management endpoint can be connected here when available." /></div></div>
      )}

      {section === 'events' && (
        <div className="db-panel">
          <div className="db-panel-header"><div><h2 className="db-panel-title">Event moderation</h2><p className="db-panel-subtitle">Review events across the platform.</p></div></div>
          <div className="db-panel-body">
            {loading ? <div className="db-skeleton" style={{ height: 140 }} /> : events.length === 0 ? (
              <Empty icon={Calendar} title="No events found" text="Events will appear here when available." />
            ) : (
              <div className="db-table-wrap">
                <table className="db-table">
                  <thead><tr><th>Event</th><th>Date</th><th>Location</th><th>Status</th></tr></thead>
                  <tbody>
                    {events.map((ev) => (
                      <tr key={ev.id}>
                        <td className="db-table-primary">{ev.title}</td>
                        <td>{formatEventDate(ev.start_time || ev.start_datetime || ev.start_date)}</td>
                        <td className="db-table-muted">{getEventLocation(ev)}</td>
                        <td><span className={`db-badge ${ev.status === 'published' ? 'green' : ev.status === 'cancelled' ? 'red' : 'gray'}`}>{ev.status || 'draft'}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {section === 'categories' && (
        <div className="db-panel">
          <div className="db-panel-header"><div><h2 className="db-panel-title">Categories</h2><p className="db-panel-subtitle">Event categories used across the platform.</p></div></div>
          <div className="db-panel-body">
            {loading ? <div className="db-skeleton" style={{ height: 120 }} /> : categories.length === 0 ? (
              <Empty icon={Folder} title="No categories found" text="Categories will appear here once created. Use the categories API to add categories." />
            ) : (
              <div className="db-table-wrap">
                <table className="db-table">
                  <thead><tr><th>Name</th><th>Slug</th><th>Description</th></tr></thead>
                  <tbody>
                    {categories.map((c) => (
                      <tr key={c.id || c.slug}><td className="db-table-primary">{c.name}</td><td className="db-table-muted">{c.slug}</td><td className="db-table-muted">{c.description || '—'}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {section === 'bookings' && (
        <div className="db-panel"><div className="db-panel-header"><div><h2 className="db-panel-title">Bookings & payments</h2><p className="db-panel-subtitle">Platform bookings and payment records.</p></div></div>
          <div className="db-panel-body"><Empty icon={CreditCard} title="Bookings/payments not connected" text="Booking and payment admin endpoints are not exposed in the current backend API. The database schema supports them." /></div></div>
      )}

      {section === 'reports' && (
        <div className="db-panel"><div className="db-panel-header"><div><h2 className="db-panel-title">Reports & analytics</h2><p className="db-panel-subtitle">Platform performance overview.</p></div></div>
          <div className="db-panel-body">
            <div className="db-stats-grid" style={{ marginBottom: 0 }}>
              <StatCard icon={Calendar} label="Events" value={loading ? '—' : stats.events} meta="From events API" />
              <StatCard icon={Folder} label="Categories" value={loading ? '—' : stats.categories} meta="From categories API" tone="green" />
              <StatCard icon={Building} label="Venues" value={loading ? '—' : stats.venues} meta="From venues API" tone="amber" />
              <StatCard icon={BarChart3} label="Revenue" value="—" meta="Payments endpoint not connected" tone="blue" />
            </div>
          </div>
        </div>
      )}

      {section === 'settings' && (
        <div className="db-panel"><div className="db-panel-header"><div><h2 className="db-panel-title">Settings</h2><p className="db-panel-subtitle">Platform configuration.</p></div></div>
          <div className="db-panel-body"><Empty icon={Settings} title="Settings coming soon" text="Platform settings will be available here in a future update." /></div></div>
      )}
    </DashboardLayout>
  )
}
