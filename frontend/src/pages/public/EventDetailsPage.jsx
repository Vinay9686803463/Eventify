import { useEffect, useMemo, useState } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import {
  Calendar, MapPin, Clock, ArrowLeft, Heart, Share2, User, Tag,
  Minus, Plus, ShieldCheck, Ticket, AlertCircle, Loader2,
} from 'lucide-react'
import { eventsApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import EmptyState from '../../components/ui/EmptyState'
import {
  formatDateRange, formatEventDate, getEventImage,
  getEventLocation, normalizeEvent, normalizeList,
} from '../../utils/eventUtils'

const MAX_QTY = 20 // matches backend RegistrationCreate quantity limit (le=20)

function inr(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  return n === 0 ? 'Free' : `₹${n.toLocaleString('en-IN')}`
}

export default function EventDetailsPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const [event, setEvent] = useState(null)
  const [ticketTypes, setTicketTypes] = useState([])
  const [loading, setLoading] = useState(true)
  const [typesLoading, setTypesLoading] = useState(true)
  const [typesError, setTypesError] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [actionError, setActionError] = useState('')
  const [busy, setBusy] = useState(false)
  const [fav, setFav] = useState(false)

  const [selectedTypeId, setSelectedTypeId] = useState(null)
  const [quantity, setQuantity] = useState(1)

  useEffect(() => {
    let mounted = true
    const load = async () => {
      setLoading(true)
      setError('')
      try {
        const res = await eventsApi.detail(id)
        const data = res?.data?.event || res?.data
        if (mounted) setEvent(normalizeEvent(data))
      } catch {
        try {
          const listRes = await eventsApi.list({ status: 'published', page_size: 100 })
          const list = normalizeList(listRes?.data).map(normalizeEvent)
          const found = list.find((e) => String(e?.id) === String(id))
          if (mounted) {
            if (found) setEvent(found)
            else {
              setEvent(null)
              setError('Event not found.')
            }
          }
        } catch {
          if (mounted) {
            setEvent(null)
            setError('Could not load this event. Please check your connection and try again.')
          }
        }
      } finally {
        if (mounted) setLoading(false)
      }
    }
    load()
    return () => { mounted = false }
  }, [id])

  // Load ticket types once we know the numeric event id.
  useEffect(() => {
    if (!event?.id) return
    let mounted = true
    const loadTypes = async () => {
      setTypesLoading(true)
      setTypesError('')
      try {
        const res = await eventsApi.ticketTypes(event.id)
        const types = normalizeList(res?.data).filter((t) => t.is_active !== false)
        if (!mounted) return
        setTicketTypes(types)
        if (types.length > 0) {
          const firstAvailable = types.find((t) => Number(t.price) >= 0)
          setSelectedTypeId((firstAvailable || types[0]).id)
        }
      } catch (err) {
        console.warn('Ticket types load failed:', err?.message || err)
        if (mounted) setTypesError('Could not load ticket options right now.')
      } finally {
        if (mounted) setTypesLoading(false)
      }
    }
    loadTypes()
    return () => { mounted = false }
  }, [event?.id])

  const selectedType = useMemo(
    () => ticketTypes.find((t) => t.id === selectedTypeId) || null,
    [ticketTypes, selectedTypeId]
  )

  const typeRemaining = useMemo(() => {
    if (!selectedType) return null
    // Availability is enforced server-side; this is only a display estimate
    // derived from the event-level seat count when type inventory is unknown.
    const seats = event?.available_seats
    const typeQty = selectedType.quantity
    if (typeof typeQty === 'number') return typeQty
    return typeof seats === 'number' ? seats : null
  }, [selectedType, event?.available_seats])

  const maxQty = Math.min(MAX_QTY, typeRemaining ?? MAX_QTY)
  const clampedQty = Math.max(1, Math.min(quantity, Math.max(1, maxQty)))
  const unitPrice = selectedType ? Number(selectedType.price) || 0
    : Number(event?.ticket_price ?? event?.min_price ?? 0) || 0
  const estimatedTotal = unitPrice * clampedQty
  const isSoldOut = event?.available_seats != null && Number(event.available_seats) <= 0
  const isFreeSelection = unitPrice === 0

  const handleShare = async () => {
    const url = window.location.href
    try {
      if (navigator.share) await navigator.share({ title: event?.title || 'Eventify event', url })
      else {
        await navigator.clipboard.writeText(url)
        setNotice('Link copied to clipboard.')
        setTimeout(() => setNotice(''), 2500)
      }
    } catch { /* user cancelled share */ }
  }

  const requireLogin = () => {
    navigate('/login', { state: { from: { pathname: `/event/${id}` } } })
  }

  const handleFreeRegister = async () => {
    if (!user) return requireLogin()
    setBusy(true)
    setActionError('')
    try {
      const payload = { quantity: clampedQty }
      if (selectedType?.id != null) payload.ticket_type_id = selectedType.id
      const res = await eventsApi.register(event.id, payload)
      const registrationId = res?.data?.id
      if (registrationId) navigate(`/booking-confirmation/${registrationId}`)
      else navigate('/attendee')
    } catch (err) {
      const msg = err?.response?.data?.detail
      setActionError(typeof msg === 'string' ? msg : 'Registration could not be completed. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const handleProceedToCheckout = () => {
    if (!user) return requireLogin()
    navigate('/checkout', {
      state: {
        eventId: event.id,
        ticketTypeId: selectedType?.id ?? null,
        quantity: clampedQty,
      },
    })
  }

  if (loading) {
    return (
      <div className="section">
        <div className="container">
          <div className="skeleton" style={{ height: 420, borderRadius: 24, marginBottom: 24 }} />
          <div className="skeleton skeleton-line" style={{ width: '40%', height: 28, marginBottom: 12 }} />
          <div className="skeleton skeleton-line" style={{ width: '60%', height: 18 }} />
        </div>
      </div>
    )
  }

  if (error || !event) {
    return (
      <div className="section">
        <div className="container">
          <EmptyState
            title={error === 'Event not found.' ? 'Event not found' : 'Unable to load event'}
            message={error || 'This event could not be found.'}
            action={<Link to="/explore" className="btn btn-primary">Browse events</Link>}
          />
        </div>
      </div>
    )
  }

  const image = getEventImage(event)
  const location = getEventLocation(event)
  const dateRange = formatDateRange(event.start_date, event.end_date)

  return (
    <div className="section" style={{ paddingTop: 32 }}>
      <div className="container">
        <button type="button" className="btn btn-ghost" style={{ paddingLeft: 0, marginBottom: 16 }} onClick={() => navigate(-1)}>
          <ArrowLeft size={18} /> Back
        </button>

        <img className="detail-media" src={image} alt={event.banner_alt || `${event.title} cover`} />

        <div className="detail-layout" style={{ marginTop: 28 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
              <div>
                <span className="badge badge-purple" style={{ marginBottom: 12 }}>{event.category_name}</span>
                <h1 style={{ fontSize: 'clamp(30px, 4vw, 44px)', lineHeight: 1.15, fontWeight: 800, letterSpacing: '-0.02em', marginBottom: 12 }}>
                  {event.title}
                </h1>
                <p style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <User size={16} /> Organized by <span style={{ color: 'var(--text)', fontWeight: 600 }}>{event.organizer_name}</span>
                </p>
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="button" className="icon-btn" aria-label="Save event" aria-pressed={fav} onClick={() => setFav((v) => !v)} style={fav ? { color: '#E11D48', borderColor: '#FECDD3', background: '#FFF1F2' } : undefined}>
                  <Heart size={18} fill={fav ? 'currentColor' : 'none'} />
                </button>
                <button type="button" className="icon-btn" aria-label="Share event" onClick={handleShare}>
                  <Share2 size={18} />
                </button>
              </div>
            </div>

            {notice && <div className="alert alert-info" style={{ marginTop: 20 }}>{notice}</div>}

            <div className="detail-meta-grid">
              <div className="detail-meta-item">
                <div className="detail-meta-label">Date &amp; time</div>
                <div className="detail-meta-value" style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                  <Calendar size={18} style={{ color: 'var(--primary)', marginTop: 2, flexShrink: 0 }} />
                  <span>{dateRange}</span>
                </div>
              </div>
              <div className="detail-meta-item">
                <div className="detail-meta-label">Location</div>
                <div className="detail-meta-value" style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                  <MapPin size={18} style={{ color: 'var(--primary)', marginTop: 2, flexShrink: 0 }} />
                  <span>{location}</span>
                </div>
              </div>
              <div className="detail-meta-item">
                <div className="detail-meta-label">Category</div>
                <div className="detail-meta-value" style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <Tag size={18} style={{ color: 'var(--primary)', flexShrink: 0 }} />
                  <span>{event.category_name}</span>
                </div>
              </div>
              <div className="detail-meta-item">
                <div className="detail-meta-label">Availability</div>
                <div className="detail-meta-value" style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <Ticket size={18} style={{ color: 'var(--primary)', flexShrink: 0 }} />
                  <span>
                    {isSoldOut
                      ? 'Sold out'
                      : event.available_seats != null
                        ? `${event.available_seats} seats available`
                        : 'Tickets available'}
                  </span>
                </div>
              </div>
            </div>

            <div className="detail-card">
              <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 14 }}>About this event</h2>
              <p style={{ color: 'var(--text-muted)', lineHeight: 1.9, whiteSpace: 'pre-line' }}>
                {event.description || 'The organizer has not added a detailed description yet. Check back soon for more information about this event.'}
              </p>
            </div>
          </div>

          <aside className="booking-card">
            <p style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>Get tickets</p>
            <div className="booking-price">
              {inr(unitPrice)}
              {unitPrice > 0 && <span>/ ticket</span>}
            </div>

            {typesLoading ? (
              <p style={{ marginTop: 20, color: 'var(--text-muted)', display: 'flex', gap: 8, alignItems: 'center' }}>
                <Loader2 size={16} className="animate-spin" /> Loading ticket options…
              </p>
            ) : typesError ? (
              <div className="alert alert-error" style={{ marginTop: 20, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{typesError}</span>
              </div>
            ) : ticketTypes.length > 0 ? (
              <div style={{ marginTop: 20 }}>
                <p className="field-label">Ticket type</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {ticketTypes.map((t) => {
                    const selected = t.id === selectedTypeId
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => { setSelectedTypeId(t.id); setQuantity(1) }}
                        aria-pressed={selected}
                        style={{
                          textAlign: 'left', width: '100%', padding: '12px 14px', borderRadius: 12,
                          border: `1px solid ${selected ? 'var(--primary)' : 'var(--border)'}`,
                          background: selected ? 'var(--lavender)' : '#fff',
                          display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12,
                        }}
                      >
                        <span>
                          <span style={{ display: 'block', fontWeight: 600, fontSize: 15 }}>{t.name}</span>
                          {t.description && <span style={{ display: 'block', fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>{t.description}</span>}
                        </span>
                        <span style={{ fontWeight: 700, color: unitPrice && Number(t.price) === 0 ? '#059669' : 'var(--text)', whiteSpace: 'nowrap' }}>
                          {inr(t.price)}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            ) : (
              <p style={{ marginTop: 16, fontSize: 14, color: 'var(--text-muted)' }}>
                General admission — {inr(event.ticket_price ?? event.min_price)}
              </p>
            )}

            <div style={{ margin: '20px 0', padding: '16px 0', borderTop: '1px solid var(--border-light)', borderBottom: '1px solid var(--border-light)' }}>
              <div className="booking-row">
                <span style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 8 }}><Calendar size={15} /> Date</span>
                <span style={{ fontWeight: 600, textAlign: 'right' }}>{formatEventDate(event.start_date)}</span>
              </div>
              <div className="booking-row">
                <span style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 8 }}><Clock size={15} /> Time (IST)</span>
                <span style={{ fontWeight: 600, textAlign: 'right' }}>{dateRange}</span>
              </div>
              <div className="booking-row" style={{ alignItems: 'center' }}>
                <span style={{ color: 'var(--text-muted)' }}>Quantity</span>
                <div className="qty-control">
                  <button type="button" className="qty-btn" aria-label="Decrease quantity" onClick={() => setQuantity((q) => Math.max(1, q - 1))} disabled={clampedQty <= 1}><Minus size={16} /></button>
                  <span className="qty-value">{clampedQty}</span>
                  <button type="button" className="qty-btn" aria-label="Increase quantity" onClick={() => setQuantity((q) => Math.min(MAX_QTY, q + 1))} disabled={clampedQty >= maxQty}><Plus size={16} /></button>
                </div>
              </div>
              <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 8 }}>
                Max {MAX_QTY} tickets per booking. Final price and availability are confirmed by the server at checkout.
              </p>
            </div>

            <div className="booking-total">
              <span>Total</span>
              <span style={{ color: 'var(--primary)', fontSize: 22 }}>{estimatedTotal === 0 ? 'Free' : `₹${estimatedTotal.toLocaleString('en-IN')}`}</span>
            </div>

            {actionError && (
              <div className="alert alert-error" style={{ marginBottom: 14, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{actionError}</span>
              </div>
            )}

            {isSoldOut ? (
              <button type="button" className="btn btn-secondary btn-block" disabled style={{ marginTop: 18, padding: '14px 20px' }}>
                Sold out
              </button>
            ) : isFreeSelection ? (
              <button type="button" className="btn btn-primary btn-block" style={{ marginTop: 18, padding: '14px 20px' }} onClick={handleFreeRegister} disabled={busy || typesLoading}>
                {busy ? 'Registering…' : user ? 'Register Free' : 'Sign in to Register'}
              </button>
            ) : (
              <button type="button" className="btn btn-primary btn-block" style={{ marginTop: 18, padding: '14px 20px' }} onClick={handleProceedToCheckout} disabled={typesLoading}>
                {user ? 'Proceed to Checkout' : 'Sign in to Checkout'}
              </button>
            )}

            {!user && !isSoldOut && (
              <p style={{ marginTop: 12, fontSize: 13, color: 'var(--text-muted)', textAlign: 'center' }}>
                New to Eventify? <Link to="/register" style={{ color: 'var(--primary)', fontWeight: 600 }}>Create an account</Link>
              </p>
            )}

            <p style={{ marginTop: 14, fontSize: 12, color: 'var(--text-muted)', display: 'flex', gap: 8, alignItems: 'flex-start', lineHeight: 1.6 }}>
              <ShieldCheck size={15} style={{ flexShrink: 0, marginTop: 1, color: '#059669' }} />
              Secure registration. Your details are protected with Eventify.
            </p>
          </aside>
        </div>
      </div>
    </div>
  )
}
