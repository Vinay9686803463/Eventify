import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  BarChart3, Building, Calendar, CreditCard, Download, Folder, Home,
 Search, Settings, Shield, Star, Ticket, Trash2, Users,
} from 'lucide-react'
import DashboardChart from '../../components/ui/DashboardChart'
import DashboardLayout from '../../components/layout/DashboardLayout'
import useDashboardSection from '../../components/layout/useDashboardSection'
import TableScroll from '../../components/ui/TableScroll'
import {
  adminApi, attendanceApi, categoriesApi, eventsApi, organizerApi,
  registrationsApi, venuesApi,
} from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { formatEventDate, getEventLocation, normalizeList } from '../../utils/eventUtils'

const emptyVenue = { name: '', address: '', city: '', country: 'India', capacity: '' }
const NAV = [
  { key: 'overview', label: 'Overview', icon: Home },
  { key: 'users', label: 'User Management', icon: Users },
  { key: 'organizers', label: 'Organizers', icon: Shield },
  { key: 'events', label: 'Event Moderation', icon: Calendar },
  { key: 'categories', label: 'Categories & Venues', icon: Folder },
  { key: 'bookings', label: 'Registrations', icon: CreditCard },
  { key: 'payments', label: 'Demo Payments', icon: CreditCard },
  { key: 'tickets', label: 'Tickets', icon: Ticket },
  { key: 'reports', label: 'Attendance Reports', icon: BarChart3 },
  { key: 'analytics', label: 'Analytics', icon: BarChart3 },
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
    <div className="db-empty" role="status">
      <div className="db-empty-icon"><Icon size={24} /></div>
      <h3 className="db-empty-title">{title}</h3>
      <p className="db-empty-text">{text}</p>
    </div>
  )
}

function ConfirmButtons({ confirming, onAsk, onConfirm, onCancel, label, busy }) {
  if (!confirming) {
    return <button type="button" className="db-btn db-btn-ghost db-btn-sm" onClick={onAsk}>{label}</button>
  }
  return (
    <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
      <span style={{ fontSize: 13, fontWeight: 600 }}>Are you sure?</span>
      <button type="button" className="db-btn db-btn-primary db-btn-sm" disabled={busy} onClick={onConfirm}>Yes</button>
      <button type="button" className="db-btn db-btn-ghost db-btn-sm" onClick={onCancel}>No</button>
    </span>
  )
}

function UsersTable({ roleFilter, currentUserId }) {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState({ items: [], total: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [confirmKey, setConfirmKey] = useState('')
  const pageSize = 10

  useEffect(() => {
    let mounted = true
    const load = async () => {
      setLoading(true)
      setError('')
      try {
        const params = { page, page_size: pageSize }
        if (roleFilter) params.role = roleFilter
        if (search.trim()) params.search = search.trim()
        const res = await adminApi.users(params)
        if (!mounted) return
        const body = res?.data || {}
        setData({ items: body.items || [], total: body.total || 0 })
      } catch {
        if (mounted) setError('Could not load users.')
      } finally {
        if (mounted) setLoading(false)
      }
    }
    load()
    return () => { mounted = false }
  }, [page, search, roleFilter, refreshKey])

  const updateUser = async (id, payload) => {
    try {
      await adminApi.updateUser(id, payload)
      setRefreshKey((k) => k + 1)
    } catch {
      setError('Could not update the user. Reload the list to check their current status.')
    } finally {
      setConfirmKey('')
    }
  }

  const pages = Math.max(1, Math.ceil((data.total || 0) / pageSize))

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <div className="input-with-icon" style={{ flex: '1 1 280px', maxWidth: 420 }}>
          <Search className="input-icon" />
          <input
            className="input"
            placeholder="Search by name or email…"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1) }}
            aria-label="Search users"
          />
        </div>
        <span style={{ color: 'var(--text-muted)', fontSize: 14 }}>{data.total} user(s)</span>
      </div>
      {error && <div className="db-notice warn" role="alert">{error} <button type="button" className="db-btn db-btn-outline db-btn-sm" onClick={() => setRefreshKey(k => k + 1)}>Retry</button></div>}
      {loading ? <div className="db-skeleton" role="status" aria-label="Loading users" style={{ height: 160 }} /> : error ? null : data.items.length === 0 ? (
        <Empty icon={Users} title="No users found" text="Try a different search or register new users first." />
      ) : (
        <>
          <TableScroll label={roleFilter ? 'Organizers' : 'User management'}>
            <table className="db-table">
              <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Joined</th><th>Actions</th></tr></thead>
              <tbody>
                {data.items.map((u) => {
                  const isSelf = u.id === currentUserId
                  return (
                    <tr key={u.id}>
                      <td className="db-table-primary">{u.full_name}</td>
                      <td className="db-table-muted">{u.email}</td>
                      <td>
                        <span className="db-badge purple" style={{ textTransform: 'capitalize' }}>{u.role}</span>
                      </td>
                      <td><span className={`db-badge ${u.is_active ? 'green' : 'red'}`}>{u.is_active ? 'Active' : 'Inactive'}</span></td>
                      <td className="db-table-muted">{u.created_at ? formatEventDate(u.created_at) : '—'}</td>
                      <td>
                        {isSelf ? (
                          <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Your account</span>
                        ) : (
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                            <select
                              className="select"
                              style={{ minHeight: 36, width: 'auto', padding: '6px 10px' }}
                              value={u.role}
                              onChange={(e) => updateUser(u.id, { role: e.target.value })}
                              aria-label={`Role for ${u.email}`}
                            >
                              <option value="attendee">Attendee</option>
                              <option value="organizer">Organizer</option>
                              <option value="admin">Admin</option>
                            </select>
                            {u.is_active ? (
                              <ConfirmButtons
                                label="Deactivate"
                                confirming={confirmKey === `deact-${u.id}`}
                                onAsk={() => setConfirmKey(`deact-${u.id}`)}
                                onCancel={() => setConfirmKey('')}
                                onConfirm={() => updateUser(u.id, { is_active: false })}
                              />
                            ) : (
                              <button type="button" className="db-btn db-btn-outline db-btn-sm" onClick={() => updateUser(u.id, { is_active: true })}>Activate</button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </TableScroll>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'flex-end' }}>
            <button type="button" className="db-btn db-btn-outline db-btn-sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</button>
            <span style={{ fontSize: 14, color: 'var(--text-muted)' }}>Page {page} of {pages}</span>
            <button type="button" className="db-btn db-btn-outline db-btn-sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next</button>
          </div>
        </>
      )}
    </div>
  )
}

function EventSelect({ events, value, onChange, label }) {
  return (
    <div>
      <label className="field-label" htmlFor="admin-event-select">{label || 'Event'}</label>
      <select id="admin-event-select" className="select" value={value} onChange={(e) => onChange(e.target.value)} style={{ maxWidth: 520 }}>
        {events.map((ev) => <option key={ev.id} value={ev.id}>{ev.title} — {ev.status}</option>)}
      </select>
    </div>
  )
}

export default function AdminDashboard() {
  const { user } = useAuth()
  const [section, setSection] = useDashboardSection(NAV)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [eventData, setEvents] = useState(null)
  const [categoryData, setCategories] = useState(null)
  const [venueData, setVenues] = useState(null)
  const events = eventData ?? []
  const categories = categoryData ?? []
  const venues = venueData ?? []
  const [usersTotal, setUsersTotal] = useState(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [confirmKey, setConfirmKey] = useState('')
  const [busyId, setBusyId] = useState(null)

  // categories form
  const [catName, setCatName] = useState('')
  const [catDesc, setCatDesc] = useState('')
  const [categoryId, setCategoryId] = useState(null)
  const resetCategory = () => { setCategoryId(null); setCatName(''); setCatDesc('') }
  // venues form
  const [venueForm, setVenueForm] = useState(emptyVenue)
  // event-scoped panels
  const [selectedEventId, setSelectedEventId] = useState('')
  const [eventRows, setEventRows] = useState([])
  const [eventRowsLoading, setEventRowsLoading] = useState(false)
  const [eventRowsError, setEventRowsError] = useState('')
  const [attendanceSummary, setAttendanceSummary] = useState(null)
  const [paymentsData, setPaymentsData] = useState({ items: [], total: 0, pages: 0, revenue_total: 0 })
  const [paymentsLoading, setPaymentsLoading] = useState(false)
  const [paymentsError, setPaymentsError] = useState('')
  const [paySearch, setPaySearch] = useState('')
  const [payStatus, setPayStatus] = useState('')
  const [payEventId, setPayEventId] = useState('')
  const [payFrom, setPayFrom] = useState('')
  const [payTo, setPayTo] = useState('')
  const [payPage, setPayPage] = useState(1)
  const [adminCheck, setAdminCheck] = useState('')

  const refresh = () => setRefreshKey((k) => k + 1)

  useEffect(() => {
    let mounted = true
    async function load() {
      setLoading(true)
      setError('')
      const [evRes, catRes, venueRes, usersRes] = await Promise.allSettled([
        organizerApi.allEvents(),
        categoriesApi.list({ include_inactive: true }),
        venuesApi.list({ include_inactive: true }),
        adminApi.users({ page_size: 1 }),
      ])
      if (!mounted) return
      if (evRes.status === 'fulfilled') setEvents(evRes.value)
      if (catRes.status === 'fulfilled') setCategories(normalizeList(catRes.value?.data))
      if (venueRes.status === 'fulfilled') setVenues(normalizeList(venueRes.value?.data))
      if (usersRes.status === 'fulfilled') setUsersTotal(usersRes.value?.data?.total ?? null)
      const failed = [evRes, catRes, venueRes, usersRes].filter((r) => r.status === 'rejected').length
      if (failed === 4) setError('Could not load admin data. Check backend connection.')
      else if (failed > 0) setError('Some admin data could not be loaded. Showing available information.')
      setLoading(false)
    }
    load()
    return () => { mounted = false }
  }, [refreshKey])

  const effectiveEventId = selectedEventId || (events.length > 0 ? String(events[0].id) : '')

  // Load event-scoped rows for bookings/tickets/reports sections.
  useEffect(() => {
    if (!effectiveEventId || !['bookings', 'tickets', 'reports'].includes(section)) return
    let mounted = true
    const load = async () => {
      setEventRowsLoading(true)
      setEventRowsError('')
      setEventRows([])
      setAttendanceSummary(null)
      try {
        if (section === 'bookings') {
          const res = await organizerApi.eventRegistrations(Number(effectiveEventId))
          if (mounted) setEventRows(normalizeList(res?.data))
        } else if (section === 'tickets') {
          const res = await organizerApi.eventTickets(Number(effectiveEventId))
          if (mounted) setEventRows(normalizeList(res?.data))
        } else {
          const [sumRes, listRes] = await Promise.allSettled([
            attendanceApi.summary(Number(effectiveEventId)),
            attendanceApi.list(Number(effectiveEventId)),
          ])
          if (!mounted) return
          if (sumRes.status === 'fulfilled') setAttendanceSummary(sumRes.value?.data || null)
          if (listRes.status === 'fulfilled') setEventRows(normalizeList(listRes.value?.data))
          if (sumRes.status === 'rejected' || listRes.status === 'rejected') setEventRowsError('Could not load all attendance data.')
        }
      } catch {
        if (mounted) setEventRowsError('Could not load event data.')
      } finally {
        if (mounted) setEventRowsLoading(false)
      }
    }
    load()
    return () => { mounted = false }
  }, [section, effectiveEventId])

  // Demo payments via the global admin payments API (paginated/filterable).
  useEffect(() => {
    if (section !== 'payments' && section !== 'analytics') return
    let mounted = true
    const load = async () => {
      setPaymentsLoading(true)
      setPaymentsError('')
      try {
        const params = { page: payPage, page_size: 10 }
        if (paySearch.trim()) params.search = paySearch.trim()
        if (payStatus) params.status = payStatus
        if (payEventId) params.event_id = Number(payEventId)
        // The payment table shows Indian dates. Include the entire last day
        // at the API's timestamp precision, independent of browser time zone.
        if (payFrom) params.date_from = `${payFrom}T00:00:00+05:30`
        if (payTo) params.date_to = `${payTo}T23:59:59.999999+05:30`
        const res = await adminApi.payments(params)
        if (!mounted) return
        const body = res?.data || {}
        setPaymentsData({
          items: body.items || [],
          total: body.total || 0,
          pages: body.pages || 0,
          revenue_total: Number(body.revenue_total || 0),
        })
      } catch {
        if (mounted) setPaymentsError('Could not load demo payment records.')
      } finally {
        if (mounted) setPaymentsLoading(false)
      }
    }
    load()
    return () => { mounted = false }
  }, [section, payPage, paySearch, payStatus, payEventId, payFrom, payTo])

  const stats = useMemo(() => ({
    events: eventData?.length ?? '—',
    categories: categoryData?.filter(c => c.is_active).length ?? '—',
    venues: venueData?.filter(v => v.is_active).length ?? '—',
    users: usersTotal,
    revenue: Number(paymentsData.revenue_total || 0),
  }), [eventData, categoryData, venueData, usersTotal, paymentsData])

  const categoryChart = useMemo(() => {
    const counts = Object.create(null)
    for (const ev of eventData ?? []) {
      const name = ev.category?.name || ev.category_name || 'Uncategorized'
      counts[name] = (counts[name] || 0) + 1
    }
    return Object.entries(counts).map(([name, count]) => ({ name, events: count }))
  }, [eventData])

  const runEventAction = async (ev, action) => {
    setBusyId(`${action}-${ev.id}`)
    setError('')
    setNotice('')
    try {
      if (action === 'publish') await eventsApi.publish(ev.id)
      else if (action === 'cancel') await eventsApi.cancel(ev.id)
      else if (action === 'feature') await eventsApi.update(ev.id, { is_featured: !ev.is_featured })
      else if (action === 'delete') await eventsApi.delete(ev.id)
      setConfirmKey('')
      setNotice(`Event "${ev.title}" updated.`)
      refresh()
    } catch (err) {
      const msg = err?.response?.data?.detail || 'Action failed.'
      setError(typeof msg === 'string' ? msg : 'Action failed.')
    } finally {
      setBusyId(null)
    }
  }

  const saveCategory = async (e) => {
    e.preventDefault()
    setBusyId('save-category')
    setNotice('')
    try {
      const payload = { name: catName.trim(), description: catDesc.trim() || null }
      if (categoryId) await categoriesApi.update(categoryId, payload)
      else await categoriesApi.create(payload)
      resetCategory()
      setNotice(categoryId ? 'Category updated.' : 'Category created.')
      refresh()
    } catch (err) {
      const msg = err?.response?.data?.detail
      setError(typeof msg === 'string' ? msg : 'Could not save category.')
    } finally {
      setBusyId(null)
    }
  }

  const toggleCategory = async (cat) => {
    try {
      await categoriesApi.update(cat.id, { is_active: cat.is_active === false })
      refresh()
    } catch {
      setError('Could not update category.')
    }
  }

  const deleteCategory = async (cat) => {
    setBusyId(`cat-${cat.id}`)
    try {
      await categoriesApi.remove(cat.id)
      if (categoryId === cat.id) resetCategory()
      setConfirmKey('')
      setNotice(`Category "${cat.name}" updated (deactivated if still referenced by events).`)
      refresh()
    } catch {
      setError('Could not delete category.')
    } finally {
      setBusyId(null)
    }
  }

  const saveVenue = async (e) => {
    e.preventDefault()
    setBusyId('save-venue')
    setNotice('')
    try {
      const payload = {
        name: venueForm.name.trim(),
        address: venueForm.address.trim(),
        city: venueForm.city.trim(),
        country: venueForm.country.trim() || 'India',
        capacity: Number(venueForm.capacity),
      }
      if (venueForm.id) await venuesApi.update(venueForm.id, payload)
      else await venuesApi.create(payload)
      setVenueForm(emptyVenue)
      setNotice(venueForm.id ? 'Venue updated.' : 'Venue created.')
      refresh()
    } catch (err) {
      const msg = err?.response?.data?.detail
      setError(typeof msg === 'string' ? msg : 'Could not save venue.')
    } finally {
      setBusyId(null)
    }
  }

  const changeVenue = async (venue, remove = false) => {
    setBusyId(`venue-${venue.id}`)
    setNotice('')
    try {
      if (remove) {
        await venuesApi.remove(venue.id)
        if (venueForm.id === venue.id) setVenueForm(emptyVenue)
        setNotice('Venue deleted or deactivated if still in use.')
      } else {
        await venuesApi.update(venue.id, { is_active: !venue.is_active })
      }
      setConfirmKey('')
      refresh()
    } catch {
      setError('Could not update venue.')
    } finally {
      setBusyId(null)
    }
  }

  const cancelRegistration = async (reg) => {
    setBusyId(`reg-${reg.id}`)
    try {
      await registrationsApi.cancel(reg.id)
      setConfirmKey('')
      setNotice('Registration cancelled and seats released.')
      setSection('bookings')
      setRefreshKey((k) => k + 1)
      setEventRows((rows) => rows.map((r) => (r.id === reg.id ? { ...r, status: 'cancelled' } : r)))
    } catch (err) {
      const msg = err?.response?.data?.detail || 'Could not cancel registration.'
      setError(typeof msg === 'string' ? msg : 'Could not cancel registration.')
    } finally {
      setBusyId(null)
    }
  }

  const exportAttendance = async () => {
    if (!effectiveEventId) return
    try {
      const res = await attendanceApi.exportCsv(Number(effectiveEventId))
      const blob = new Blob([res.data], { type: 'text/csv' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `attendance-event-${effectiveEventId}.csv`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    } catch {
      setError('Attendance export failed.')
    }
  }

  const checkAdmin = async () => {
    try {
      const res = await adminApi.check()
      setAdminCheck(`Admin authorization confirmed (role: ${res?.data?.role || user?.role || 'admin'}).`)
    } catch {
      setAdminCheck('Admin check failed — your session may no longer have admin access.')
    }
  }

  const navItems = NAV.map((item) => ({ ...item, active: section === item.key, onClick: () => setSection(item.key) }))

  return (
    <DashboardLayout
      title={section === 'overview' ? 'Admin dashboard' : NAV.find((n) => n.key === section)?.label}
      subtitle={section === 'overview' ? `Welcome, ${user?.full_name || 'Admin'}. Monitor and manage the Eventify platform.` : 'Platform administration.'}
      navItems={navItems}
    >
      {(loading || (eventRowsLoading && ['bookings', 'tickets', 'reports'].includes(section)) || (paymentsLoading && ['payments', 'analytics'].includes(section))) && <span className="sr-only" role="status">Loading admin data…</span>}
      {error && <div className="db-notice warn" role="alert">{error} <button className="db-btn db-btn-sm db-btn-outline" onClick={refresh}>Retry</button></div>}
      {notice && <div className="db-notice" role="status" style={{ marginBottom: 16 }}>{notice}</div>}

      {section === 'overview' && (
        <>
          <div className="db-stats-grid">
            <StatCard icon={Calendar} label="Events" value={loading ? '—' : stats.events} meta="All events on the platform" />
            <StatCard icon={Folder} label="Categories" value={loading ? '—' : stats.categories} meta="Active categories" tone="green" />
            <StatCard icon={Building} label="Venues" value={loading ? '—' : stats.venues} meta="Registered venues" tone="amber" />
            <StatCard icon={Users} label="Users" value={loading ? '—' : (stats.users ?? '—')} meta="Registered accounts" tone="blue" />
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
                <TableScroll label="Recent events">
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
                </TableScroll>
              )}
            </div>
          </div>
        </>
      )}

      {section === 'users' && (
        <div className="db-panel"><div className="db-panel-header"><div><h2 className="db-panel-title">User management</h2><p className="db-panel-subtitle">Search, paginate, change roles, activate or deactivate accounts.</p></div></div>
          <div className="db-panel-body"><UsersTable currentUserId={user?.id} /></div></div>
      )}

      {section === 'organizers' && (
        <div className="db-panel"><div className="db-panel-header"><div><h2 className="db-panel-title">Organizers</h2><p className="db-panel-subtitle">Accounts with the organizer role.</p></div></div>
          <div className="db-panel-body"><UsersTable roleFilter="organizer" currentUserId={user?.id} /></div></div>
      )}

      {section === 'events' && (
        <div className="db-panel">
          <div className="db-panel-header"><div><h2 className="db-panel-title">Event moderation</h2><p className="db-panel-subtitle">Publish, cancel, feature or delete any event (admin).</p></div></div>
          <div className="db-panel-body">
            {loading ? <div className="db-skeleton" style={{ height: 140 }} /> : events.length === 0 ? (
              <Empty icon={Calendar} title="No events found" text="Events will appear here when available." />
            ) : (
              <TableScroll label="Event moderation">
                <table className="db-table">
                  <thead><tr><th>Event</th><th>Date</th><th>Location</th><th>Status</th><th>Featured</th><th>Actions</th></tr></thead>
                  <tbody>
                    {events.map((ev) => (
                      <tr key={ev.id}>
                        <td className="db-table-primary">{ev.title}</td>
                        <td>{formatEventDate(ev.start_time || ev.start_datetime || ev.start_date)}</td>
                        <td className="db-table-muted">{getEventLocation(ev)}</td>
                        <td><span className={`db-badge ${ev.status === 'published' ? 'green' : ev.status === 'cancelled' ? 'red' : 'gray'}`}>{ev.status || 'draft'}</span></td>
                        <td>{ev.is_featured ? <Star size={16} fill="currentColor" color="#D97706" /> : '—'}</td>
                        <td>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {ev.status === 'draft' && <button type="button" className="db-btn db-btn-primary db-btn-sm" disabled={busyId != null} onClick={() => runEventAction(ev, 'publish')}>Publish</button>}
                            {ev.status === 'published' && <button type="button" className="db-btn db-btn-ghost db-btn-sm" disabled={busyId != null} onClick={() => runEventAction(ev, 'cancel')}>Cancel</button>}
                            <button type="button" className="db-btn db-btn-outline db-btn-sm" disabled={busyId != null} onClick={() => runEventAction(ev, 'feature')}>{ev.is_featured ? 'Unfeature' : 'Feature'}</button>
                            <ConfirmButtons
                              label={<><Trash2 size={13} /> Delete</>}
                              confirming={confirmKey === `evdel-${ev.id}`}
                              onAsk={() => setConfirmKey(`evdel-${ev.id}`)}
                              onCancel={() => setConfirmKey('')}
                              onConfirm={() => runEventAction(ev, 'delete')}
                              busy={busyId != null}
                            />
                          </div>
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

      {section === 'categories' && (
        <div style={{ display: 'grid', gap: 20 }}>
          <div className="db-panel">
            <div className="db-panel-header"><div><h2 className="db-panel-title">Categories</h2><p className="db-panel-subtitle">Referenced categories are deactivated on delete instead of losing history.</p></div></div>
            <div className="db-panel-body">
              {loading ? <div className="db-skeleton" style={{ height: 120 }} /> : categories.length === 0 ? (
                <Empty icon={Folder} title="No categories found" text="Create the first category below." />
              ) : (
                <TableScroll label="Categories">
                  <table className="db-table">
                    <thead><tr><th>Name</th><th>Slug</th><th>Description</th><th>Status</th><th>Actions</th></tr></thead>
                    <tbody>
                      {categories.map((c) => (
                        <tr key={c.id || c.slug}>
                          <td className="db-table-primary">{c.name}</td>
                          <td className="db-table-muted">{c.slug}</td>
                          <td className="db-table-muted">{c.description || '—'}</td>
                          <td><span className={`db-badge ${c.is_active === false ? 'red' : 'green'}`}>{c.is_active === false ? 'inactive' : 'active'}</span></td>
                          <td>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              <button type="button" className="db-btn db-btn-outline db-btn-sm" onClick={() => {
                                setCategoryId(c.id); setCatName(c.name); setCatDesc(c.description || '')
                                document.getElementById('new-cat')?.focus()
                              }}>Edit</button>
                              <button type="button" className="db-btn db-btn-outline db-btn-sm" onClick={() => toggleCategory(c)}>{c.is_active === false ? 'Activate' : 'Deactivate'}</button>
                              <ConfirmButtons
                                label={<><Trash2 size={13} /> Delete</>}
                                confirming={confirmKey === `cat-${c.id}`}
                                onAsk={() => setConfirmKey(`cat-${c.id}`)}
                                onCancel={() => setConfirmKey('')}
                                onConfirm={() => deleteCategory(c)}
                                busy={busyId != null}
                              />
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TableScroll>
              )}
              <form onSubmit={saveCategory} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', marginTop: 20 }}>
                <div>
                  <label className="field-label" htmlFor="new-cat">{categoryId ? 'Category name' : 'New category'}</label>
                  <input id="new-cat" className="input" required value={catName} onChange={(e) => setCatName(e.target.value)} placeholder="e.g. Comedy" />
                </div>
                <div style={{ flex: '1 1 260px' }}>
                  <label className="field-label" htmlFor="new-cat-desc">Description</label>
                  <input id="new-cat-desc" className="input" value={catDesc} onChange={(e) => setCatDesc(e.target.value)} />
                </div>
                <button type="submit" disabled={busyId != null} className="db-btn db-btn-primary db-btn-sm">{categoryId ? 'Save category' : 'Add category'}</button>
                {categoryId && <button type="button" className="db-btn db-btn-ghost db-btn-sm" onClick={resetCategory}>Cancel edit</button>}
              </form>
            </div>
          </div>

          <div className="db-panel">
            <div className="db-panel-header"><div><h2 className="db-panel-title">Venues</h2><p className="db-panel-subtitle">Registered venues available to organizers.</p></div></div>
            <div className="db-panel-body">
              {loading ? <div className="db-skeleton" style={{ height: 100 }} /> : venues.length === 0 ? (
                <Empty icon={Building} title="No venues yet" text="Add venues below so organizers can assign them to events." />
              ) : (
                <TableScroll label="Venues">
                  <table className="db-table">
                    <thead><tr><th>Name</th><th>City</th><th>Capacity</th><th>Status</th><th>Actions</th></tr></thead>
                    <tbody>
                      {venues.map((v) => (
                        <tr key={v.id}>
                          <td className="db-table-primary">{v.name}</td>
                          <td className="db-table-muted">{v.city}</td>
                          <td>{v.capacity}</td>
                          <td><span className={`db-badge ${v.is_active === false ? 'red' : 'green'}`}>{v.is_active === false ? 'inactive' : 'active'}</span></td>
                          <td><div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            <button type="button" className="db-btn db-btn-outline db-btn-sm" onClick={() => {
                              setVenueForm(v)
                              document.getElementById('v-name')?.focus()
                            }}>Edit</button>
                            <button type="button" disabled={busyId != null} className="db-btn db-btn-outline db-btn-sm" onClick={() => changeVenue(v)}>{v.is_active ? 'Deactivate' : 'Activate'}</button>
                            <ConfirmButtons label="Delete" confirming={confirmKey === `venue-${v.id}`}
                              onAsk={() => setConfirmKey(`venue-${v.id}`)} onCancel={() => setConfirmKey('')}
                              onConfirm={() => changeVenue(v, true)} busy={busyId != null} />
                          </div></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TableScroll>
              )}
              <form onSubmit={saveVenue} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', marginTop: 20 }}>
                <div><label className="field-label" htmlFor="v-name">Name</label><input id="v-name" className="input" required value={venueForm.name} onChange={(e) => setVenueForm((f) => ({ ...f, name: e.target.value }))} /></div>
                <div><label className="field-label" htmlFor="v-addr">Address</label><input id="v-addr" className="input" required value={venueForm.address} onChange={(e) => setVenueForm((f) => ({ ...f, address: e.target.value }))} /></div>
                <div><label className="field-label" htmlFor="v-city">City</label><input id="v-city" className="input" required value={venueForm.city} onChange={(e) => setVenueForm((f) => ({ ...f, city: e.target.value }))} /></div>
                <div><label className="field-label" htmlFor="v-cap">Capacity</label><input id="v-cap" className="input" type="number" min="1" required value={venueForm.capacity} onChange={(e) => setVenueForm((f) => ({ ...f, capacity: e.target.value }))} /></div>
                <div><label className="field-label" htmlFor="v-country">Country</label><input id="v-country" className="input" required value={venueForm.country} onChange={(e) => setVenueForm((f) => ({ ...f, country: e.target.value }))} /></div>
                <button type="submit" disabled={busyId != null} className="db-btn db-btn-primary db-btn-sm">{venueForm.id ? 'Save venue' : 'Add venue'}</button>
                {venueForm.id && <button type="button" className="db-btn db-btn-ghost db-btn-sm" onClick={() => setVenueForm(emptyVenue)}>Cancel edit</button>}
              </form>
            </div>
          </div>
        </div>
      )}

      {section === 'bookings' && (
        <div className="db-panel">
          <div className="db-panel-header"><div><h2 className="db-panel-title">Registrations</h2><p className="db-panel-subtitle">Bookings for a selected event. Admins can cancel any registration.</p></div></div>
          <div className="db-panel-body">
            {events.length === 0 ? <Empty icon={CreditCard} title="No events" text="Events will appear here once created." /> : (
              <div style={{ display: 'grid', gap: 16 }}>
                <EventSelect events={events} value={effectiveEventId} onChange={setSelectedEventId} />
                {eventRowsError && <div className="db-notice warn" role="alert">{eventRowsError}</div>}
                {eventRowsLoading ? <div className="db-skeleton" style={{ height: 140 }} /> : eventRowsError ? null : eventRows.length === 0 ? (
                  <Empty icon={CreditCard} title="No registrations" text="No bookings for this event yet." />
                ) : (
                  <TableScroll label="Registrations">
                    <table className="db-table">
                      <thead><tr><th>Reference</th><th>User ID</th><th>Qty</th><th>Total</th><th>Status</th><th>Action</th></tr></thead>
                      <tbody>
                        {eventRows.map((r) => (
                          <tr key={r.id}>
                            <td className="db-table-primary">{r.registration_number || `#${r.id}`}</td>
                            <td>{r.user_id}</td>
                            <td>{r.quantity}</td>
                            <td>{Number(r.total_amount) === 0 ? 'Free' : `₹${Number(r.total_amount || 0).toLocaleString('en-IN')}`}</td>
                            <td><span className="db-badge purple">{r.status}</span></td>
                            <td>
                              {r.status === 'cancelled' ? <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>—</span> : (
                                <ConfirmButtons
                                  label="Cancel"
                                  confirming={confirmKey === `reg-${r.id}`}
                                  onAsk={() => setConfirmKey(`reg-${r.id}`)}
                                  onCancel={() => setConfirmKey('')}
                                  onConfirm={() => cancelRegistration(r)}
                                  busy={busyId != null}
                                />
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </TableScroll>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {section === 'payments' && (
        <div className="db-panel">
          <div className="db-panel-header"><div><h2 className="db-panel-title">Demo payment records</h2><p className="db-panel-subtitle">Paid registrations across all events (simulated payments — registration-based ticketing is the system of record).</p></div></div>
          <div className="db-panel-body">
            <div className="payment-filters" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 16 }}>
              <div style={{ flex: '1 1 220px', maxWidth: 320 }}>
                <label className="field-label" htmlFor="pay-search">Search</label>
                <input id="pay-search" className="input" placeholder="Reference, event or user email" value={paySearch} onChange={(e) => { setPaySearch(e.target.value); setPayPage(1) }} />
              </div>
              <div>
                <label className="field-label" htmlFor="pay-status">Status</label>
                <select id="pay-status" className="select" value={payStatus} onChange={(e) => { setPayStatus(e.target.value); setPayPage(1) }}>
                  <option value="">All statuses</option>
                  <option value="confirmed">Confirmed</option>
                  <option value="pending">Pending</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
              <div>
                <label className="field-label" htmlFor="pay-event">Event</label>
                <select id="pay-event" className="select" value={payEventId} onChange={(e) => { setPayEventId(e.target.value); setPayPage(1) }}>
                  <option value="">All events</option>
                  {events.map((ev) => <option key={ev.id} value={ev.id}>{ev.title}</option>)}
                </select>
              </div>
              <div>
                <label className="field-label" htmlFor="pay-from">From</label>
                <input id="pay-from" className="input" type="date" value={payFrom} onChange={(e) => { setPayFrom(e.target.value); setPayPage(1) }} />
              </div>
              <div>
                <label className="field-label" htmlFor="pay-to">To</label>
                <input id="pay-to" className="input" type="date" value={payTo} onChange={(e) => { setPayTo(e.target.value); setPayPage(1) }} />
              </div>
            </div>
            {!paymentsLoading && !paymentsError && <p style={{ color: 'var(--text-muted)', fontSize: 14, marginBottom: 14 }}>
              {paymentsData.total} record(s) · Confirmed revenue in view: <strong style={{ color: 'var(--text)' }}>₹{Number(paymentsData.revenue_total || 0).toLocaleString('en-IN')}</strong>
            </p>}
            {paymentsLoading ? <div className="db-skeleton" style={{ height: 160 }} /> : paymentsError ? (
              <div className="db-notice warn" role="alert">{paymentsError}</div>
            ) : paymentsData.items.length === 0 ? (
              <Empty icon={CreditCard} title="No demo payments found" text="Adjust the filters, or wait for attendees to book paid events." />
            ) : (
              <>
                <TableScroll label="Demo payments">
                  <table className="db-table">
                    <thead><tr><th>Date</th><th>Event</th><th>Booking ref</th><th>User</th><th>Qty</th><th>Amount</th><th>Status</th></tr></thead>
                    <tbody>
                      {paymentsData.items.map((r) => (
                        <tr key={r.id}>
                          <td>{r.registered_at ? formatEventDate(r.registered_at) : '—'}</td>
                          <td>{r.event_title || 'Event'}</td>
                          <td className="db-table-primary">{r.registration_number || `#${r.id}`}</td>
                          <td className="db-table-muted">{r.user_email || r.user_id}</td>
                          <td>{r.quantity}</td>
                          <td>₹{Number(r.total_amount || 0).toLocaleString('en-IN')}</td>
                          <td><span className={`db-badge ${r.status === 'confirmed' ? 'green' : r.status === 'cancelled' ? 'red' : 'purple'}`}>{r.status}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TableScroll>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'flex-end', marginTop: 14 }}>
                  <button type="button" className="db-btn db-btn-outline db-btn-sm" disabled={payPage <= 1} onClick={() => setPayPage((p) => Math.max(1, p - 1))}>Previous</button>
                  <span style={{ fontSize: 14, color: 'var(--text-muted)' }}>Page {payPage} of {Math.max(1, paymentsData.pages)}</span>
                  <button type="button" className="db-btn db-btn-outline db-btn-sm" disabled={payPage >= paymentsData.pages} onClick={() => setPayPage((p) => p + 1)}>Next</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {section === 'tickets' && (
        <div className="db-panel">
          <div className="db-panel-header"><div><h2 className="db-panel-title">Tickets</h2><p className="db-panel-subtitle">Issued tickets and check-in status for a selected event.</p></div></div>
          <div className="db-panel-body">
            {events.length === 0 ? <Empty icon={Ticket} title="No events" text="Tickets will appear here once issued." /> : (
              <div style={{ display: 'grid', gap: 16 }}>
                <EventSelect events={events} value={effectiveEventId} onChange={setSelectedEventId} />
                {eventRowsError && <div className="db-notice warn" role="alert">{eventRowsError}</div>}
                {eventRowsLoading ? <div className="db-skeleton" style={{ height: 140 }} /> : eventRowsError ? null : eventRows.length === 0 ? (
                  <Empty icon={Ticket} title="No tickets" text="No tickets have been issued for this event yet." />
                ) : (
                  <TableScroll label="Tickets">
                    <table className="db-table">
                      <thead><tr><th>Ticket</th><th>Status</th><th>Issued</th><th>Checked in</th></tr></thead>
                      <tbody>
                        {eventRows.map((t) => (
                          <tr key={t.id}>
                            <td className="db-table-primary">{t.ticket_number || `#${t.id}`}</td>
                            <td><span className={`db-badge ${t.status === 'checked_in' ? 'green' : t.status === 'void' ? 'red' : 'purple'}`}>{String(t.status || '').replace('_', ' ')}</span></td>
                            <td className="db-table-muted">{t.issued_at ? formatEventDate(t.issued_at) : t.created_at ? formatEventDate(t.created_at) : '—'}</td>
                            <td className="db-table-muted">{t.checked_in_at ? formatEventDate(t.checked_in_at) : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </TableScroll>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {section === 'reports' && (
        <div className="db-panel">
          <div className="db-panel-header">
            <div><h2 className="db-panel-title">Attendance reports</h2><p className="db-panel-subtitle">Check-in summary and attendee list per event.</p></div>
            <button type="button" className="db-btn db-btn-outline db-btn-sm" onClick={exportAttendance} disabled={!effectiveEventId}><Download size={15} /> Export CSV</button>
          </div>
          <div className="db-panel-body">
            {events.length === 0 ? <Empty icon={BarChart3} title="No events" text="Attendance reports will be available once events exist." /> : (
              <div style={{ display: 'grid', gap: 16 }}>
                <EventSelect events={events} value={effectiveEventId} onChange={setSelectedEventId} />
                {eventRowsError && <div className="db-notice warn" role="alert">{eventRowsError}</div>}
                {attendanceSummary && (
                  <div className="db-stats-grid" style={{ marginBottom: 0 }}>
                    <StatCard icon={Ticket} label="Tickets issued" value={attendanceSummary.total_issued_tickets} meta="For selected event" />
                    <StatCard icon={Users} label="Checked in" value={attendanceSummary.total_checked_in} meta="Attendees scanned in" tone="green" />
                  </div>
                )}
                {eventRowsLoading ? <div className="db-skeleton" style={{ height: 120 }} /> : eventRowsError && !eventRows.length ? null : eventRows.length === 0 ? (
                  <Empty icon={BarChart3} title="No attendance records" text="Check-ins for this event will appear here." />
                ) : (
                  <TableScroll label="Attendance reports">
                    <table className="db-table">
                      <thead><tr><th>Ticket</th><th>Method</th><th>Status</th><th>Checked in</th><th>By (user ID)</th></tr></thead>
                      <tbody>
                        {eventRows.map((a, i) => (
                          <tr key={a.id || i}>
                            <td className="db-table-primary">{a.ticket_number || (a.ticket_id ? `#${a.ticket_id}` : '—')}</td>
                            <td>{a.check_in_method || a.method || 'qr'}</td>
                            <td><span className="db-badge green">{a.status || 'checked_in'}</span></td>
                            <td className="db-table-muted">{a.checked_in_at ? formatEventDate(a.checked_in_at) : '—'}</td>
                            <td>{a.checked_in_by ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </TableScroll>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {section === 'analytics' && (
        <div className="db-panel">
          <div className="db-panel-header"><div><h2 className="db-panel-title">Analytics</h2><p className="db-panel-subtitle">Platform overview from live API data.</p></div></div>
          <div className="db-panel-body">
            <div className="db-stats-grid" style={{ marginBottom: 24 }}>
              <StatCard icon={Calendar} label="Events" value={loading ? '—' : stats.events} meta="From events API" />
              <StatCard icon={Users} label="Users" value={loading ? '—' : (stats.users ?? '—')} meta="Registered accounts" tone="green" />
              <StatCard icon={Building} label="Venues" value={loading ? '—' : stats.venues} meta="From venues API" tone="amber" />
              <StatCard icon={CreditCard} label="Demo revenue" value={paymentsLoading || paymentsError ? '—' : `₹${stats.revenue.toLocaleString('en-IN')}`} meta="Confirmed demo payments (current filter)" tone="blue" />
            </div>
            {paymentsError && <div className="db-notice warn" role="alert">{paymentsError}</div>}
            {categoryChart.length === 0 ? (
              <Empty icon={BarChart3} title="No chart data" text="Events by category will chart here once events exist." />
            ) : (
              <DashboardChart data={categoryChart} field="events" label="Events" />
            )}
          </div>
        </div>
      )}

      {section === 'settings' && (
        <div className="db-panel">
          <div className="db-panel-header"><div><h2 className="db-panel-title">Settings</h2><p className="db-panel-subtitle">Platform configuration (environment-managed).</p></div></div>
          <div className="db-panel-body">
            <div style={{ display: 'grid', gap: 18, maxWidth: 640 }}>
              <div><span className="db-table-muted">Signed in as</span><div style={{ fontWeight: 600 }}>{user?.full_name || 'Admin'} ({user?.email || '—'})</div></div>
              <div><span className="db-table-muted">Role</span><div><span className="db-badge purple" style={{ textTransform: 'capitalize' }}>{user?.role || 'admin'}</span></div></div>
              <div>
                <button type="button" className="db-btn db-btn-outline db-btn-sm" onClick={checkAdmin}><Shield size={15} /> Verify admin authorization</button>
                {adminCheck && <p role="status" style={{ marginTop: 10, fontSize: 14, color: 'var(--text-muted)' }}>{adminCheck}</p>}
              </div>
              <p style={{ fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.7 }}>
                Database, JWT and CORS settings are managed through server environment variables and are never shown here.
                Registration-based ticketing is the system of record for bookings and demo payments; the planned bookings/payments tables are not used by the live flow.
              </p>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <Link to="/explore" className="db-btn db-btn-outline db-btn-sm">View storefront</Link>
                <Link to="/organizer" className="db-btn db-btn-ghost db-btn-sm">Organizer portal</Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  )
}
