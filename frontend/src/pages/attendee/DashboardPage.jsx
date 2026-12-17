import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Bell,
  Calendar,
  CalendarCheck2,
  Compass,
  CreditCard,
  Download,
  Heart,
  Home,
  Settings,
  Ticket,
  User,
} from 'lucide-react'
import DashboardLayout from '../../components/layout/DashboardLayout'
import useDashboardSection from '../../components/layout/useDashboardSection'
import TableScroll from '../../components/ui/TableScroll'
import {
  dashboardApi,
  favoritesApi,
  notificationsApi,
  registrationsApi,
  ticketsApi,
} from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { formatEventDate, getEventLocation, normalizeList } from '../../utils/eventUtils'

const NAV = [
  { key: 'overview', label: 'Overview', icon: Home },
  { key: 'explore', label: 'Explore Events', icon: Compass },
  { key: 'registrations', label: 'My Registrations', icon: CalendarCheck2 },
  { key: 'bookings', label: 'My Bookings', icon: Ticket },
  { key: 'tickets', label: 'My Tickets', icon: Ticket },
  { key: 'payments', label: 'Payment History', icon: CreditCard },
  { key: 'saved', label: 'Saved Events', icon: Heart },
  { key: 'notifications', label: 'Notifications', icon: Bell },
  { key: 'profile', label: 'My Profile', icon: User },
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
    <div className="db-empty" role="status">
      <div className="db-empty-icon"><Icon size={24} /></div>
      <h3 className="db-empty-title">{title}</h3>
      <p className="db-empty-text">{text}</p>
      {action && <div className="db-empty-actions">{action}</div>}
    </div>
  )
}

const listLoaders = {
  registrations: registrationsApi.myRegistrations,
  bookings: registrationsApi.myRegistrations,
  payments: registrationsApi.myRegistrations,
  tickets: ticketsApi.myTickets,
  saved: favoritesApi.list,
  notifications: notificationsApi.list,
}

export default function AttendeeDashboard() {
  const { user } = useAuth()
  const [section, setSection] = useDashboardSection(NAV.filter(item => !['explore', 'profile'].includes(item.key)))
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [summary, setSummary] = useState(null)
  const [recent, setRecent] = useState({ registrations: [], tickets: [], upcoming: [] })
  const [list, setList] = useState(null)
  // A slower overview response must not truncate a full list opened by email.
  const rows = list?.section === section ? list.rows : []
  const registrations = section === 'overview' ? recent.registrations : rows
  const tickets = section === 'overview' ? recent.tickets : rows
  const [recommended, setRecommended] = useState([])
  const [downloadingId, setDownloadingId] = useState(null)
  const [downloadError, setDownloadError] = useState('')
  const favorites = rows
  const notifications = rows
  const [confirmingCancelId, setConfirmingCancelId] = useState(null)
  const [cancelBusyId, setCancelBusyId] = useState(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const listLoading = Boolean(listLoaders[section]) && (list?.section !== section || list?.key !== refreshKey)
  const listFailed = !listLoading && list?.section === section && list.failed

  useEffect(() => {
    let mounted = true
    async function load() {
      setLoading(true)
      setError('')
      try {
        const res = await dashboardApi.summary()

        if (!mounted) return

        const data = res?.data || {}
        const stats = data.stats || {}
        setSummary(stats)

        setRecent({
          registrations: data.recent_registrations || [],
          tickets: data.recent_tickets || [],
          upcoming: data.upcoming_registrations || [],
        })

        setRecommended((data.recommended_events || []).slice(0, 4))
      } catch {
        if (mounted) setError('Could not load your dashboard data right now. Please try again.')
      } finally {
        if (mounted) setLoading(false)
      }
    }
    load()
    return () => { mounted = false }
  }, [refreshKey])

  // Section requests must not invalidate the independent overview request.
  useEffect(() => {
    const load = listLoaders[section]
    if (!load) return
    let mounted = true
    load()
      .then((res) => {
        if (!mounted) return
        const rows = normalizeList(res?.data)
        setList({ section, key: refreshKey, rows })
      })
      .catch(() => {
        if (mounted) setList({ section, key: refreshKey, rows: [], failed: true })
      })
    return () => { mounted = false }
  }, [section, refreshKey])

  const upcoming = recent.upcoming

  const cancelBooking = async (registration) => {
    setCancelBusyId(registration.id)
    try {
      await registrationsApi.cancel(registration.id)
      setConfirmingCancelId(null)
      setRefreshKey((k) => k + 1)
    } catch (err) {
      setError(err.response?.data?.code === 'already_checked_in'
        ? 'This booking cannot be cancelled because a ticket has already been used.'
        : 'Could not cancel this booking. Please try again.')
    } finally {
      setCancelBusyId(null)
    }
  }

  const downloadReceipt = async (registration) => {
    setDownloadError('')
    try {
      const res = await registrationsApi.receipt(registration.id)
      const blob = new Blob([res.data], { type: 'text/plain' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `booking-${registration.registration_number || registration.id}.txt`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    } catch {
      setDownloadError('Receipt download failed. Please try again.')
    }
  }

  const resumePayment = async (registration) => {
    setCancelBusyId(registration.id)
    try {
      await registrationsApi.payDemo(registration.id, 'success')
      setRefreshKey(k => k + 1)
    } catch (err) {
      const detail = err.response?.data?.detail
      setError(typeof detail === 'string' ? detail : 'Could not complete demo payment. Check My Bookings and retry.')
    } finally {
      setCancelBusyId(null)
    }
  }

  const renderCancelAction = (r) => {
    if (r.status === 'cancelled' || r.status === 'expired') {
      return <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>—</span>
    }
    if (confirmingCancelId === r.id) {
      return (
        <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>Cancel?</span>
          <button type="button" className="db-btn db-btn-primary db-btn-sm" disabled={cancelBusyId === r.id} onClick={() => cancelBooking(r)}>Yes</button>
          <button type="button" className="db-btn db-btn-ghost db-btn-sm" onClick={() => setConfirmingCancelId(null)}>No</button>
        </span>
      )
    }
    return (
      <span style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
        {r.status === 'pending' && r.event_status === 'published' && (
          <button type="button" className="db-btn db-btn-primary db-btn-sm" disabled={cancelBusyId != null} onClick={() => resumePayment(r)}>Complete demo payment</button>
        )}
        <button type="button" className="db-btn db-btn-outline db-btn-sm" onClick={() => downloadReceipt(r)}>Receipt</button>
        {r.tickets?.some(ticket => ticket.status === 'checked_in')
          ? <span className="db-table-muted">Checked in</span>
          : <button type="button" className="db-btn db-btn-ghost db-btn-sm" onClick={() => setConfirmingCancelId(r.id)}>Cancel booking</button>}
      </span>
    )
  }

  const downloadTicketQr = async (ticketId) => {
    setDownloadingId(ticketId)
    setDownloadError('')
    try {
      const res = await ticketsApi.downloadQr(ticketId, 'png')
      const blob = new Blob([res.data], { type: 'image/png' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `ticket-${ticketId}.png`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    } catch {
      setDownloadError('QR download failed. Please try again.')
    } finally {
      setDownloadingId(null)
    }
  }

  const navItems = NAV.map((item) => ({
    ...item,
    active: section === item.key,
    onClick: ['explore', 'profile'].includes(item.key) ? undefined : () => setSection(item.key),
    to: item.key === 'explore' ? '/explore' : item.key === 'profile' ? '/attendee/profile' : undefined,
  }))

  const title = NAV.find((n) => n.key === section)?.label || 'Dashboard'

  return (
    <DashboardLayout
      title={section === 'overview' ? `Welcome back, ${user?.full_name?.split(' ')[0] || 'there'}` : title}
      subtitle={section === 'overview'
        ? 'Track your registrations, tickets, and upcoming events in one place.'
        : 'Manage your Eventify attendee experience.'}
      navItems={navItems}
      actions={section !== 'explore' ? <Link to="/explore" className="db-btn db-btn-primary">Explore events</Link> : <Link to="/explore" className="db-btn db-btn-primary">Browse events</Link>}
    >
      {(error || listFailed) && (
        <div className="db-notice warn" role="alert" style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <span>{listFailed ? `${title} could not be loaded.` : error}</span>
          <button type="button" className="db-btn db-btn-outline db-btn-sm" onClick={() => setRefreshKey((k) => k + 1)}>Retry</button>
        </div>
      )}
      {downloadError && <div className="db-notice warn" role="alert">{downloadError}</div>}
      {(listLoading || (section === 'overview' && loading)) && <span className="sr-only" role="status">Loading {title}…</span>}

      {section === 'overview' && (
        <>
          <div className="db-stats-grid">
            <StatCard icon={Calendar} label="Upcoming events" value={summary ? summary.upcoming_events : '—'} meta="Events you're registered for" tone="" />
            <StatCard icon={CalendarCheck2} label="Registrations" value={summary ? summary.registrations : '—'} meta="Total registrations" tone="green" />
            <StatCard icon={Ticket} label="My tickets" value={summary ? summary.tickets : '—'} meta="Tickets available" tone="amber" />
            <StatCard icon={Heart} label="Saved events" value={summary ? summary.saved_events : '—'} meta="Saved to your account" tone="blue" />
          </div>

          <div className="db-grid-2">
            <div className="db-panel">
              <div className="db-panel-header">
                <div>
                  <h2 className="db-panel-title">Upcoming bookings</h2>
                  <p className="db-panel-subtitle">Your next registered events.</p>
                </div>
                <button className="db-btn db-btn-ghost db-btn-sm" onClick={() => setSection('registrations')}>View all</button>
              </div>
              <div className="db-panel-body">
                {loading ? (
                  <div style={{ display: 'grid', gap: 12 }}>
                    {[1,2,3].map(i => <div key={i} className="db-skeleton" style={{ height: 56 }} />)}
                  </div>
                ) : upcoming.length === 0 ? (
                  <Empty icon={Calendar} title="No upcoming events" text="When you register for an event, it will appear here." action={<Link to="/explore" className="db-btn db-btn-primary db-btn-sm">Find events</Link>} />
                ) : (
                  <div className="db-list">
                    {upcoming.slice(0, 4).map((r) => (
                      <div className="db-list-item" key={r.id || r.registration_id}>
                        <div>
                          <p className="db-list-title">{r.event?.title || r.event_title || 'Event'}</p>
                          <p className="db-list-meta">{formatEventDate(r.event?.start_time || r.event?.start_datetime || r.event_start_time)} · {getEventLocation(r.event || r)}</p>
                        </div>
                        <span className={`db-badge ${r.status === 'cancelled' ? 'red' : 'green'}`}>{r.status || 'registered'}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="db-panel">
              <div className="db-panel-header">
                <div>
                  <h2 className="db-panel-title">Recent activity</h2>
                  <p className="db-panel-subtitle">Latest account activity.</p>
                </div>
              </div>
              <div className="db-panel-body">
                {loading ? (
                  <div style={{ display: 'grid', gap: 12 }}>{[1,2,3].map(i => <div key={i} className="db-skeleton" style={{ height: 44 }} />)}</div>
                ) : registrations.length === 0 && tickets.length === 0 ? (
                  <Empty icon={Bell} title="No activity yet" text="Your registrations and ticket activity will show up here." />
                ) : (
                  <div className="db-list">
                    {registrations.slice(0, 3).map((r) => (
                      <div className="db-list-item" key={`reg-${r.id}`}>
                        <div>
                          <p className="db-list-title">Registered for {r.event?.title || r.event_title || 'an event'}</p>
                          <p className="db-list-meta">{r.created_at ? formatEventDate(r.created_at) : 'Recent'}</p>
                        </div>
                      </div>
                    ))}
                    {tickets.slice(0, 2).map((t) => (
                      <div className="db-list-item" key={`tic-${t.id}`}>
                        <div>
                          <p className="db-list-title">Ticket issued</p>
                          <p className="db-list-meta">{t.ticket_code || t.ticket_number || `Ticket #${t.id}`}</p>
                        </div>
                        <span className="db-badge purple">{t.status || 'active'}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="db-panel">
            <div className="db-panel-header">
              <div>
                <h2 className="db-panel-title">Recommended events</h2>
                <p className="db-panel-subtitle">Discover events you might like.</p>
              </div>
              <Link to="/explore" className="db-btn db-btn-ghost db-btn-sm">Explore all</Link>
            </div>
            <div className="db-panel-body">
              {loading ? <div className="db-skeleton" style={{ height: 120 }} /> : recommended.length === 0 ? (
                <Empty icon={Compass} title="No recommendations yet" text="Published events will appear here once they are available." action={<Link to="/explore" className="db-btn db-btn-outline db-btn-sm">Browse events</Link>} />
              ) : (
                <TableScroll label="Recommended events">
                  <table className="db-table">
                    <thead><tr><th>Event</th><th>Date</th><th>Location</th><th>Status</th><th>Action</th></tr></thead>
                    <tbody>
                      {recommended.map((ev) => (
                        <tr key={ev.id}>
                          <td><Link to={`/event/${ev.id}`} className="db-table-primary" style={{ textDecoration: 'none' }}>{ev.title || ev.name}</Link></td>
                          <td>{formatEventDate(ev.start_date || ev.start_time || ev.date)}</td>
                          <td className="db-table-muted">{getEventLocation(ev)}</td>
                          <td><span className="db-badge green">{ev.status || 'published'}</span></td>
                          <td><Link to={`/event/${ev.id}`} className="db-btn db-btn-outline db-btn-sm">View</Link></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TableScroll>
              )}
            </div>
          </div>
        </>
      )}

      {section === 'registrations' && (
        <div className="db-panel">
          <div className="db-panel-header">
            <div><h2 className="db-panel-title">My registrations</h2><p className="db-panel-subtitle">Events you have registered for.</p></div>
          </div>
          <div className="db-panel-body">
            {listLoading ? <div className="db-skeleton" style={{ height: 120 }} /> : listFailed ? null : registrations.length === 0 ? (
              <Empty icon={CalendarCheck2} title="No registrations yet" text="When you register for events, they’ll show up here." action={<Link to="/explore" className="db-btn db-btn-primary db-btn-sm">Explore events</Link>} />
            ) : (
              <TableScroll label="My registrations">
                <table className="db-table">
                  <thead><tr><th>Event</th><th>Date</th><th>Location</th><th>Status</th><th>Action</th></tr></thead>
                  <tbody>
                    {registrations.map((r) => (
                      <tr key={r.id}>
                        <td className="db-table-primary">{r.event?.title || r.event_title || 'Event'}</td>
                        <td>{formatEventDate(r.event?.start_time || r.event?.start_datetime || r.event_start_time)}</td>
                        <td className="db-table-muted">{r.event_location || getEventLocation(r.event || r)}</td>
                        <td><span className={`db-badge ${r.status === 'cancelled' ? 'red' : 'green'}`}>{r.status || 'registered'}</span></td>
                        <td>{renderCancelAction(r)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableScroll>
            )}
          </div>
        </div>
      )}

      {section === 'tickets' && (
        <div className="db-panel">
          <div className="db-panel-header">
            <div><h2 className="db-panel-title">My tickets</h2><p className="db-panel-subtitle">Your issued tickets and check-in status.</p></div>
          </div>
          <div className="db-panel-body">
            {listLoading ? <div className="db-skeleton" style={{ height: 120 }} /> : listFailed ? null : tickets.length === 0 ? (
              <Empty icon={Ticket} title="No tickets yet" text="Tickets will appear here after you register for an event." action={<Link to="/explore" className="db-btn db-btn-primary db-btn-sm">Find events</Link>} />
            ) : (
              <TableScroll label="My tickets">
                <table className="db-table">
                  <thead><tr><th>Ticket</th><th>Event</th><th>Status</th><th>Issued</th><th>QR</th></tr></thead>
                  <tbody>
                    {tickets.map((t) => (
                      <tr key={t.id}>
                        <td className="db-table-primary">{t.ticket_code || t.ticket_number || `#${t.id}`}</td>
                        <td>{t.event?.title || t.event_title || recent.tickets.find(item => item.id === t.id)?.event_title || '—'}</td>
                        <td><span className={`db-badge ${t.status === 'checked_in' ? 'green' : 'purple'}`}>{t.event_status === 'cancelled' ? 'Event cancelled' : t.status}</span></td>
                        <td className="db-table-muted">{t.created_at ? formatEventDate(t.created_at) : '—'}</td>
                        <td>
                          <button type="button" className="db-btn db-btn-outline db-btn-sm" onClick={() => downloadTicketQr(t.id)} disabled={downloadingId === t.id || t.status !== 'issued' || t.event_status !== 'published'}>
                            <Download size={14} /> {downloadingId === t.id ? '…' : 'QR'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableScroll>
            )}
          </div>
        </div>
      )}

      {section === 'bookings' && (
        <div className="db-panel">
          <div className="db-panel-header">
            <div><h2 className="db-panel-title">My bookings</h2><p className="db-panel-subtitle">All your event bookings and their current status.</p></div>
          </div>
          <div className="db-panel-body">
            {listLoading ? <div className="db-skeleton" style={{ height: 120 }} /> : listFailed ? null : registrations.length === 0 ? (
              <Empty icon={Ticket} title="No bookings yet" text="When you book tickets, they will appear here." action={<Link to="/explore" className="db-btn db-btn-primary db-btn-sm">Explore events</Link>} />
            ) : (
              <TableScroll label="My bookings">
                <table className="db-table">
                  <thead><tr><th>Booking</th><th>Event</th><th>Tickets</th><th>Total</th><th>Status</th><th>Action</th></tr></thead>
                  <tbody>
                    {registrations.map((r) => (
                      <tr key={r.id}>
                        <td className="db-table-primary">{r.registration_number || `#${r.id}`}</td>
                        <td>{r.event?.title || r.event_title || 'Event'}</td>
                        <td>{r.quantity || 1}</td>
                        <td>{Number(r.total_amount) === 0 ? 'Free' : `₹${Number(r.total_amount || 0).toLocaleString('en-IN')}`}</td>
                        <td><span className={`db-badge ${r.status === 'confirmed' ? 'green' : r.status === 'cancelled' ? 'red' : 'purple'}`}>{r.status || 'pending'}</span></td>
                        <td>{renderCancelAction(r)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableScroll>
            )}
          </div>
        </div>
      )}

      {section === 'payments' && (
        <div className="db-panel">
          <div className="db-panel-header">
            <div><h2 className="db-panel-title">Payment history</h2><p className="db-panel-subtitle">Demo payments for your bookings. No real charges are made.</p></div>
          </div>
          <div className="db-panel-body">
            {listLoading ? <div className="db-skeleton" style={{ height: 120 }} /> : listFailed ? null : registrations.filter((r) => Number(r.total_amount) > 0).length === 0 ? (
              <Empty icon={CreditCard} title="No payments yet" text="Completed demo payments for paid events will appear here." action={<Link to="/explore" className="db-btn db-btn-primary db-btn-sm">Explore events</Link>} />
            ) : (
              <TableScroll label="Payment history">
                <table className="db-table">
                  <thead><tr><th>Date</th><th>Event</th><th>Booking ref</th><th>Amount</th><th>Status</th><th>Action</th></tr></thead>
                  <tbody>
                    {registrations.filter((r) => Number(r.total_amount) > 0).map((r) => (
                      <tr key={r.id}>
                        <td>{r.registered_at ? formatEventDate(r.registered_at) : '—'}</td>
                        <td>{r.event?.title || r.event_title || 'Event'}</td>
                        <td className="db-table-primary">{r.registration_number || `#${r.id}`}</td>
                        <td>₹{Number(r.total_amount || 0).toLocaleString('en-IN')}</td>
                        <td><span className={`db-badge ${r.status === 'confirmed' ? 'green' : r.status === 'cancelled' ? 'red' : 'purple'}`}>{r.status || 'pending'}</span></td>
                        <td>{renderCancelAction(r)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableScroll>
            )}
          </div>
        </div>
      )}

      {section === 'saved' && (
        <div className="db-panel">
          <div className="db-panel-header">
            <div><h2 className="db-panel-title">Saved events</h2><p className="db-panel-subtitle">Events you saved with the heart icon.</p></div>
          </div>
          <div className="db-panel-body">
            {listLoading ? (
              <div style={{ display: 'grid', gap: 12 }}>
                {[1,2,3].map(i => <div key={i} className="db-skeleton" style={{ height: 56 }} />)}
              </div>
            ) : listFailed ? null : favorites.length === 0 ? (
              <Empty icon={Heart} title="No saved events yet" text="Tap the heart on any event to save it to your account." action={<Link to="/explore" className="db-btn db-btn-primary db-btn-sm">Browse events</Link>} />
            ) : (
              <TableScroll label="Saved events">
                <table className="db-table">
                  <thead><tr><th>Event</th><th>Saved</th><th>Action</th></tr></thead>
                  <tbody>
                    {favorites.map((f) => (
                      <tr key={f.id}>
                        <td className="db-table-primary"><Link to={`/event/${f.event_id}`}>{f.event_title || f.event_slug || `Event #${f.event_id}`}</Link></td>
                        <td className="db-table-muted">{f.created_at ? formatEventDate(f.created_at) : '—'}</td>
                        <td>
                          <button
                            type="button"
                            className="db-btn db-btn-ghost db-btn-sm"
                            onClick={async () => { try { await favoritesApi.remove(f.event_id); setRefreshKey((k) => k + 1) } catch { setError('Could not remove this saved event.') } }}
                          >
                            Remove
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableScroll>
            )}
          </div>
        </div>
      )}

      {section === 'notifications' && (
        <div className="db-panel">
          <div className="db-panel-header">
            <div><h2 className="db-panel-title">Notifications</h2><p className="db-panel-subtitle">Updates about your events and account.</p></div>
            {!listLoading && notifications.some((n) => !n.is_read) && (
              <button
                type="button"
                className="db-btn db-btn-outline db-btn-sm"
                onClick={async () => { try { await notificationsApi.markAllRead(); setRefreshKey((k) => k + 1) } catch { setError('Could not mark notifications as read.') } }}
              >
                Mark all read
              </button>
            )}
          </div>
          <div className="db-panel-body">
            {listLoading ? <div className="db-skeleton" style={{ height: 120 }} /> : listFailed ? null : notifications.length === 0 ? (
              <Empty icon={Bell} title="No notifications yet" text="Notifications about your registrations or events will appear here." />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {notifications.map((n) => (
                  <div key={n.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '14px 16px', border: '1px solid var(--border)', borderRadius: 12, background: n.is_read ? 'var(--surface)' : 'var(--lavender)', flexWrap: 'wrap' }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: n.is_read ? 600 : 800 }}>{n.title}</div>
                      <div style={{ color: 'var(--text-muted)', fontSize: 14, marginTop: 2 }}>{n.message}</div>
                      <div style={{ color: 'var(--text-muted)', fontSize: 12, marginTop: 4 }}>{n.created_at ? formatEventDate(n.created_at) : ''} · {n.type || 'system'}</div>
                    </div>
                    {!n.is_read && (
                      <button
                        type="button"
                        className="db-btn db-btn-outline db-btn-sm"
                        onClick={async () => { try { await notificationsApi.markRead(n.id); setRefreshKey((k) => k + 1) } catch { setError('Could not mark this notification as read.') } }}
                      >
                        Mark read
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {section === 'settings' && (
        <div className="db-panel">
          <div className="db-panel-header">
            <div><h2 className="db-panel-title">Settings</h2><p className="db-panel-subtitle">Account and notification preferences.</p></div>
          </div>
          <div className="db-panel-body">
            <div style={{ display: 'grid', gap: 16, maxWidth: 640 }}>
              <p style={{ color: 'var(--text-muted)', lineHeight: 1.7 }}>Manage your account from these sections:</p>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <Link to="/attendee/profile" className="db-btn db-btn-primary db-btn-sm">Profile &amp; password</Link>
                <button type="button" className="db-btn db-btn-outline db-btn-sm" onClick={() => setSection('notifications')}>Notifications{summary?.unread_notifications > 0 ? ` (${summary.unread_notifications} unread)` : ''}</button>
                <button type="button" className="db-btn db-btn-ghost db-btn-sm" onClick={() => setSection('saved')}>Saved events</button>
                <button type="button" className="db-btn db-btn-ghost db-btn-sm" onClick={() => setSection('bookings')}>My bookings</button>
              </div>
              <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>Email and role are managed by Eventify support; name and password changes are available instantly in Profile &amp; security.</p>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  )
}
