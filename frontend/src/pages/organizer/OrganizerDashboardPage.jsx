import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  BarChart3,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  Folder,
  Home,
  Loader2,
  QrCode,
  ScanLine,
  Settings,
  ShieldCheck,
  Ticket,
  User,
  Users,
} from 'lucide-react'
import DashboardLayout from '../../components/layout/DashboardLayout'
import { attendanceApi, organizerApi } from '../../api/client'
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

function QrScannerPanel({ events }) {
  const [eventId, setEventId] = useState('')
  const [token, setToken] = useState('')
  const [manualTicketId, setManualTicketId] = useState('')
  const [busy, setBusy] = useState('')
  const [result, setResult] = useState(null)
  const [history, setHistory] = useState([])

  const effectiveEventId = eventId || (events.length > 0 ? String(events[0].id) : '')

  const pushHistory = (entry) => setHistory((h) => [entry, ...h].slice(0, 8))

  const runVerify = async () => {
    if (!effectiveEventId || !token.trim()) return
    setBusy('verify')
    setResult(null)
    try {
      const res = await attendanceApi.verify(Number(effectiveEventId), token.trim())
      const data = res?.data
      setResult({
        tone: data?.valid ? 'success' : 'warn',
        title: data?.valid ? 'Ticket is valid' : 'Ticket already used',
        message: data?.valid
          ? `Ticket ${data.ticket_number} is valid and not yet checked in. Registration status: ${data.registration_status}.`
          : `Ticket ${data?.ticket_number || ''} has already been checked in (status: ${data?.ticket_status || 'checked_in'}). Do not admit again.`,
      })
      pushHistory({ label: data?.valid ? 'Verified valid' : 'Verified — already used', detail: data?.ticket_number || '', ok: !!data?.valid })
    } catch (err) {
      const msg = err?.response?.data?.detail || 'Verification failed. Check the QR token and selected event.'
      setResult({ tone: 'error', title: 'Verification failed', message: typeof msg === 'string' ? msg : 'Verification failed.' })
      pushHistory({ label: 'Verify failed', detail: typeof msg === 'string' ? msg : '', ok: false })
    } finally {
      setBusy('')
    }
  }

  const runCheckIn = async () => {
    if (!effectiveEventId || !token.trim()) return
    setBusy('checkin')
    setResult(null)
    try {
      const res = await attendanceApi.checkIn(Number(effectiveEventId), token.trim())
      const data = res?.data
      setResult({
        tone: 'success',
        title: 'Check-in successful',
        message: `Ticket ${data?.ticket_number || ''} checked in at ${data?.checked_in_at ? formatEventDate(data.checked_in_at) : '—'} (method: ${data?.method || 'qr'}).`,
      })
      pushHistory({ label: 'Checked in', detail: data?.ticket_number || '', ok: true })
    } catch (err) {
      const msg = err?.response?.data?.detail || 'Check-in failed.'
      const duplicate = err?.response?.status === 409
      setResult({
        tone: duplicate ? 'warn' : 'error',
        title: duplicate ? 'Already checked in' : 'Check-in failed',
        message: typeof msg === 'string' ? msg : 'Check-in failed.',
      })
      pushHistory({ label: duplicate ? 'Duplicate scan rejected' : 'Check-in failed', detail: typeof msg === 'string' ? msg : '', ok: false })
    } finally {
      setBusy('')
    }
  }

  const runManual = async () => {
    const ticketId = Number(manualTicketId)
    if (!effectiveEventId || !Number.isFinite(ticketId) || ticketId <= 0) return
    setBusy('manual')
    setResult(null)
    try {
      const res = await attendanceApi.manualCheckIn(Number(effectiveEventId), ticketId)
      const data = res?.data
      setResult({
        tone: 'success',
        title: 'Manual check-in successful',
        message: `Ticket ${data?.ticket_number || `#${ticketId}`} checked in.`,
      })
      pushHistory({ label: 'Manual check-in', detail: data?.ticket_number || String(ticketId), ok: true })
    } catch (err) {
      const msg = err?.response?.data?.detail || 'Manual check-in failed.'
      setResult({ tone: 'error', title: 'Manual check-in failed', message: typeof msg === 'string' ? msg : 'Manual check-in failed.' })
      pushHistory({ label: 'Manual check-in failed', detail: typeof msg === 'string' ? msg : '', ok: false })
    } finally {
      setBusy('')
    }
  }

  if (events.length === 0) {
    return <Empty icon={QrCode} title="No events to scan for" text="You have no events yet. Tickets can only be scanned for events you organize." />
  }

  return (
    <div style={{ display: 'grid', gap: 20 }}>
      <div>
        <label className="field-label" htmlFor="scan-event">Event</label>
        <select id="scan-event" className="select" value={effectiveEventId} onChange={(e) => setEventId(e.target.value)}>
          {events.map((ev) => (
            <option key={ev.id} value={ev.id}>{ev.title} — {formatEventDate(ev.start_time || ev.start_datetime || ev.start_date)}</option>
          ))}
        </select>
      </div>

      <div>
        <label className="field-label" htmlFor="scan-token">QR token</label>
        <textarea
          id="scan-token"
          className="input"
          rows={3}
          placeholder="Paste the attendee's QR token here (camera scanning is not available in this browser build)"
          value={token}
          onChange={(e) => setToken(e.target.value)}
        />
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 12 }}>
          <button type="button" className="btn btn-outline btn-sm" onClick={runVerify} disabled={!token.trim() || busy === 'verify'}>
            {busy === 'verify' ? <Loader2 size={15} className="animate-spin" /> : <ShieldCheck size={15} />} Verify ticket
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={runCheckIn} disabled={!token.trim() || busy === 'checkin'}>
            {busy === 'checkin' ? <Loader2 size={15} className="animate-spin" /> : <ScanLine size={15} />} Check in ticket
          </button>
        </div>
      </div>

      {result && (
        <div className={`alert ${result.tone === 'error' ? 'alert-error' : result.tone === 'warn' ? 'alert-info' : 'alert-success'}`} role="status" style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          {result.tone === 'error' ? <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} /> : <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 2 }} />}
          <span><strong>{result.title}.</strong> {result.message}</span>
        </div>
      )}

      <div>
        <label className="field-label" htmlFor="scan-manual">Manual check-in by ticket ID</label>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <input id="scan-manual" className="input" type="number" min="1" placeholder="Ticket ID" value={manualTicketId} onChange={(e) => setManualTicketId(e.target.value)} style={{ maxWidth: 220 }} />
          <button type="button" className="btn btn-outline btn-sm" onClick={runManual} disabled={busy === 'manual'}>
            {busy === 'manual' ? <Loader2 size={15} className="animate-spin" /> : <ScanLine size={15} />} Manual check-in
          </button>
        </div>
        <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 8 }}>
          Check-in opens shortly before the event start (server-enforced window). Duplicate scans are rejected automatically.
        </p>
      </div>

      {history.length > 0 && (
        <div>
          <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 10 }}>Recent scans</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {history.map((h, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '10px 14px', border: '1px solid var(--border)', borderRadius: 10, fontSize: 14 }}>
                <span style={{ fontWeight: 600, color: h.ok ? '#059669' : '#B91C1C' }}>{h.label}</span>
                <span style={{ color: 'var(--text-muted)' }}>{h.detail}</span>
              </div>
            ))}
          </div>
        </div>
      )}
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
          <div className="db-panel-header"><div><h2 className="db-panel-title">QR ticket scanner</h2><p className="db-panel-subtitle">Verify and check in attendee QR tickets for your events.</p></div></div>
          <div className="db-panel-body">
            {loading ? <div className="db-skeleton" style={{ height: 160 }} /> : <QrScannerPanel events={events} />}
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
