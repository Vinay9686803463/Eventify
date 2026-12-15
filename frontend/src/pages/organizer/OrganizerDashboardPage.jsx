import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  BarChart3,
  Calendar,
  CalendarPlus,
  Folder,
  Home,
  QrCode,
  Settings,
  Ticket,
  User,
  Users,
} from 'lucide-react'
import DashboardLayout from '../../components/layout/DashboardLayout'
import { organizerApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { formatEventDate, getEventLocation, normalizeList } from '../../utils/eventUtils'

const NAV = [
  { key: 'overview', label: 'Overview', icon: Home },
  { key: 'events', label: 'My Events', icon: Calendar },
  { key: 'create', label: 'Create Event', icon: CalendarPlus },
  { key: 'registrations', label: 'Registrations', icon: Folder },
  { key: 'tickets', label: 'Ticket Management', icon: Ticket },
  { key: 'scanner', label: 'QR Scanner', icon: QrCode },
  { key: 'attendees', label: 'Attendees', icon: Users },
  { key: 'analytics', label: 'Analytics', icon: BarChart3 },
  { key: 'profile', label: 'Profile', icon: User },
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

function Empty({ icon: Icon, title, text, action }) {
  return (
    <div className="db-empty">
      <div className="db-empty-icon"><Icon size={24} /></div>
      <h3 className="db-empty-title">{title}</h3>
      <p className="db-empty-text">{text}</p>
      {action && <div className="db-empty-actions">{action}</div>}
    </div>
  )
}

export default function OrganizerDashboard() {
  const { user } = useAuth()
  const [section, setSection] = useState('overview')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [events, setEvents] = useState([])

  useEffect(() => {
    let mounted = true
    async function load() {
      setLoading(true)
      setError('')
      try {
        const res = await organizerApi.myEvents({ page_size: 50 })
        if (mounted) setEvents(normalizeList(res?.data))
      } catch (e) {
        if (mounted) setError(e?.response?.data?.detail || 'Could not load organizer events. Please try again.')
      } finally {
        if (mounted) setLoading(false)
      }
    }
    load()
    return () => { mounted = false }
  }, [])

  const [now] = useState(() => Date.now())
  const stats = useMemo(() => {
    const total = events.length
    const published = events.filter((e) => e.status === 'published').length
    const upcoming = events.filter((e) => {
      const t = new Date(e.start_time || e.start_datetime || e.start_date || 0).getTime()
      return !Number.isNaN(t) && t >= now
    }).length
    return { total, published, upcoming }
  }, [events, now])

  const navItems = NAV.map((item) => ({ ...item, active: section === item.key, onClick: () => setSection(item.key) }))

  return (
    <DashboardLayout
      title={section === 'overview' ? `Organizer dashboard` : NAV.find(n => n.key === section)?.label}
      subtitle={section === 'overview' ? `Welcome back, ${user?.full_name?.split(' ')[0] || 'Organizer'}. Manage your events and track performance.` : 'Manage your organizer workspace.'}
      navItems={navItems}
      actions={<button className="db-btn db-btn-primary" onClick={() => setSection('create')}><CalendarPlus size={16} /> Create event</button>}
    >
      {error && <div className="db-notice warn">{error}</div>}

      {section === 'overview' && (
        <>
          <div className="db-stats-grid">
            <StatCard icon={Calendar} label="Total events" value={loading ? '—' : stats.total} meta="Events in your account" />
            <StatCard icon={Folder} label="Published" value={loading ? '—' : stats.published} meta="Live/published events" tone="green" />
            <StatCard icon={Ticket} label="Upcoming" value={loading ? '—' : stats.upcoming} meta="Events starting soon" tone="amber" />
            <StatCard icon={BarChart3} label="Revenue" value="—" meta="Connect payments to track revenue" tone="blue" />
          </div>

          <div className="db-panel">
            <div className="db-panel-header">
              <div>
                <h2 className="db-panel-title">Recent events</h2>
                <p className="db-panel-subtitle">Events you created or manage.</p>
              </div>
              <button className="db-btn db-btn-ghost db-btn-sm" onClick={() => setSection('events')}>View all</button>
            </div>
            <div className="db-panel-body">
              {loading ? <div className="db-skeleton" style={{ height: 140 }} /> : events.length === 0 ? (
                <Empty icon={Calendar} title="No events yet" text="Create your first event to start managing registrations and tickets." action={<button className="db-btn db-btn-primary db-btn-sm" onClick={() => setSection('create')}>Create event</button>} />
              ) : (
                <div className="db-table-wrap">
                  <table className="db-table">
                    <thead><tr><th>Event</th><th>Date</th><th>Location</th><th>Status</th></tr></thead>
                    <tbody>
                      {events.slice(0, 6).map((ev) => (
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

      {section === 'events' && (
        <div className="db-panel">
          <div className="db-panel-header">
            <div><h2 className="db-panel-title">My events</h2><p className="db-panel-subtitle">All events owned by your organizer account.</p></div>
            <button className="db-btn db-btn-primary db-btn-sm" onClick={() => setSection('create')}>Create event</button>
          </div>
          <div className="db-panel-body">
            {loading ? <div className="db-skeleton" style={{ height: 140 }} /> : events.length === 0 ? (
              <Empty icon={Calendar} title="No events yet" text="Your created events will appear here." action={<button className="db-btn db-btn-primary db-btn-sm" onClick={() => setSection('create')}>Create event</button>} />
            ) : (
              <div className="db-table-wrap">
                <table className="db-table">
                  <thead><tr><th>Event</th><th>Date</th><th>Location</th><th>Capacity</th><th>Status</th></tr></thead>
                  <tbody>
                    {events.map((ev) => (
                      <tr key={ev.id}>
                        <td className="db-table-primary">{ev.title}</td>
                        <td>{formatEventDate(ev.start_time || ev.start_datetime || ev.start_date)}</td>
                        <td className="db-table-muted">{getEventLocation(ev)}</td>
                        <td className="db-table-muted">{ev.capacity ?? '—'}</td>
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

      {section === 'create' && (
        <div className="db-panel" style={{ maxWidth: 860 }}>
          <div className="db-panel-header">
            <div><h2 className="db-panel-title">Create event</h2><p className="db-panel-subtitle">Event creation form.</p></div>
          </div>
          <div className="db-panel-body">
            <Empty icon={CalendarPlus} title="Event creation" text="The event creation form will be connected to the organizer events API. For now, use the API or contact an admin to create events." action={<Link to="/explore" className="db-btn db-btn-outline db-btn-sm">View published events</Link>} />
          </div>
        </div>
      )}

      {section === 'registrations' && (
        <div className="db-panel">
          <div className="db-panel-header"><div><h2 className="db-panel-title">Registrations</h2><p className="db-panel-subtitle">Registration management for your events.</p></div></div>
          <div className="db-panel-body">
            <Empty icon={Folder} title="Registrations" text={events.length === 0 ? 'Create an event first to receive registrations.' : 'Select an event from My Events to view registrations. Per-event registration management is available via the organizer event APIs.'} action={events.length === 0 ? <button className="db-btn db-btn-primary db-btn-sm" onClick={() => setSection('create')}>Create event</button> : <button className="db-btn db-btn-outline db-btn-sm" onClick={() => setSection('events')}>Go to My Events</button>} />
          </div>
        </div>
      )}

      {section === 'tickets' && (
        <div className="db-panel">
          <div className="db-panel-header"><div><h2 className="db-panel-title">Ticket management</h2><p className="db-panel-subtitle">Manage ticket types and issued tickets.</p></div></div>
          <div className="db-panel-body">
            <Empty icon={Ticket} title="Ticket management" text="Ticket types and issued tickets are managed per event. Select an event to manage tickets when the per-event UI is connected." action={<button className="db-btn db-btn-outline db-btn-sm" onClick={() => setSection('events')}>Go to My Events</button>} />
          </div>
        </div>
      )}

      {section === 'scanner' && (
        <div className="db-panel">
          <div className="db-panel-header"><div><h2 className="db-panel-title">QR ticket scanner</h2><p className="db-panel-subtitle">Check in attendees at the venue.</p></div></div>
          <div className="db-panel-body">
            <Empty icon={QrCode} title="QR scanner" text="The QR check-in scanner will be available here. Use the attendance API endpoints for check-in operations in the meantime." />
          </div>
        </div>
      )}

      {section === 'attendees' && (
        <div className="db-panel">
          <div className="db-panel-header"><div><h2 className="db-panel-title">Attendees</h2><p className="db-panel-subtitle">Attendees across your events.</p></div></div>
          <div className="db-panel-body">
            <Empty icon={Users} title="Attendees" text="Attendee lists are available per event. Open an event to view registrations and attendee details." action={<button className="db-btn db-btn-outline db-btn-sm" onClick={() => setSection('events')}>Go to My Events</button>} />
          </div>
        </div>
      )}

      {section === 'analytics' && (
        <div className="db-panel">
          <div className="db-panel-header"><div><h2 className="db-panel-title">Analytics</h2><p className="db-panel-subtitle">Performance insights for your events.</p></div></div>
          <div className="db-panel-body">
            {loading ? <div className="db-skeleton" style={{ height: 140 }} /> : (
              <>
                <div className="db-stats-grid" style={{ marginBottom: 0 }}>
                  <StatCard icon={Calendar} label="Total events" value={stats.total} meta="All time" />
                  <StatCard icon={BarChart3} label="Published" value={stats.published} meta="Currently published" tone="green" />
                  <StatCard icon={Ticket} label="Upcoming" value={stats.upcoming} meta="Scheduled ahead" tone="amber" />
                  <StatCard icon={Users} label="Registrations" value="—" meta="Per-event data available" tone="blue" />
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {section === 'profile' && (
        <div className="db-panel" style={{ maxWidth: 760 }}>
          <div className="db-panel-header"><div><h2 className="db-panel-title">Organizer profile</h2><p className="db-panel-subtitle">Your account information.</p></div></div>
          <div className="db-panel-body">
            <div style={{ display: 'grid', gap: 18, gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
              <div><div className="db-table-muted" style={{ marginBottom: 4 }}>Name</div><div className="db-table-primary">{user?.full_name || '—'}</div></div>
              <div><div className="db-table-muted" style={{ marginBottom: 4 }}>Email</div><div className="db-table-primary">{user?.email || '—'}</div></div>
              <div><div className="db-table-muted" style={{ marginBottom: 4 }}>Role</div><div><span className="db-badge purple" style={{ textTransform: 'capitalize' }}>{user?.role || 'organizer'}</span></div></div>
            </div>
          </div>
        </div>
      )}

      {section === 'settings' && (
        <div className="db-panel">
          <div className="db-panel-header"><div><h2 className="db-panel-title">Settings</h2><p className="db-panel-subtitle">Organizer settings.</p></div></div>
          <div className="db-panel-body">
            <Empty icon={Settings} title="Settings coming soon" text="Organizer settings will be available here in a future update." />
          </div>
        </div>
      )}
    </DashboardLayout>
  )
}
