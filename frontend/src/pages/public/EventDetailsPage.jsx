import { useEffect, useMemo, useState } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { Calendar, MapPin, Clock, ArrowLeft, Heart, Share2, User, Tag, Minus, Plus, ShieldCheck, Ticket } from 'lucide-react'
import { eventsApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import EmptyState from '../../components/ui/EmptyState'
import { formatDateRange, formatPrice, getEventImage, getEventLocation, normalizeList } from '../../utils/eventUtils'

function normalizeEvent(e) {
  if (!e) return null
  return {
    ...e,
    id: e.id ?? e.event_id,
    title: e.title || e.name || 'Untitled event',
    description: e.description || '',
    start_date: e.start_date || e.start_time || e.date,
    end_date: e.end_date || e.end_time,
    city: e.city || e.venue?.city || '',
    venue_name: e.venue_name || e.venue?.name || '',
    category_name: e.category_name || e.category?.name || e.category || 'Event',
    banner_url: e.banner_url || e.image_url || e.cover_image || e.image || '',
    min_price: e.min_price ?? e.price ?? e.ticket_price ?? null,
    is_free: e.is_free ?? (Number(e.min_price ?? e.price ?? 0) === 0),
    organizer_name: e.organizer_name || e.organizer?.full_name || e.organizer?.name || 'Event organizer',
    available_seats: e.available_seats ?? e.capacity ?? null,
  }
}

export default function EventDetailsPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const [event, setEvent] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [qty, setQty] = useState(1)
  const [fav, setFav] = useState(false)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let mounted = true
    const load = async () => {
      setLoading(true)
      setError('')
      try {
        // Try direct fetch
        const res = await eventsApi.detail(id)
        const data = res?.data?.event || res?.data
        if (mounted) setEvent(normalizeEvent(data))
      } catch {
        // Fallback: fetch list and find by id (handles APIs that don't support /events/:id)
        try {
          const listRes = await eventsApi.list({ status: 'published' })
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

  const priceNumber = useMemo(() => {
    if (!event) return 0
    if (event.is_free) return 0
    const n = Number(event.min_price ?? event.price ?? 0)
    return Number.isFinite(n) ? n : 0
  }, [event])

  const total = priceNumber * qty
  const priceLabel = formatPrice(event || {})

  const handleShare = async () => {
    const url = window.location.href
    try {
      if (navigator.share) {
        await navigator.share({ title: event?.title || 'Eventify event', url })
      } else {
        await navigator.clipboard.writeText(url)
        setNotice('Link copied to clipboard.')
        setTimeout(() => setNotice(''), 2500)
      }
    } catch {
      // user cancelled share
    }
  }

  const handleBooking = () => {
    if (!user) {
      navigate('/login', { state: { from: { pathname: `/event/${id}` } } })
      return
    }
    // Booking endpoint exists in backend; full checkout flow depends on ticket type selection.
    // We route logged-in users to their dashboard area rather than faking a confirmed booking.
    setNotice('Booking is available from your account. Please use the event registration flow from your dashboard while ticket selection is being finalized.')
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
                <button type="button" className={`icon-btn ${fav ? 'active' : ''}`} aria-label="Save event" aria-pressed={fav} onClick={() => setFav((v) => !v)} style={fav ? { color: '#E11D48', borderColor: '#FECDD3', background: '#FFF1F2' } : undefined}>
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
                <div className="detail-meta-label">Date & time</div>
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
                  <span>{event.available_seats != null ? `${event.available_seats} seats available` : 'See ticket options'}</span>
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
              {priceLabel}
              {priceLabel !== 'Free' && <span>/ ticket</span>}
            </div>

            <div style={{ margin: '20px 0', padding: '16px 0', borderTop: '1px solid var(--border-light)', borderBottom: '1px solid var(--border-light)' }}>
              <div className="booking-row">
                <span style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 8 }}><Calendar size={15} /> Date</span>
                <span style={{ fontWeight: 600, textAlign: 'right' }}>{formatDateRange(event.start_date, null).split('•')[0].trim()}</span>
              </div>
              <div className="booking-row">
                <span style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 8 }}><Clock size={15} /> Time</span>
                <span style={{ fontWeight: 600 }}>{formatDateRange(event.start_date, event.end_date).includes('•') ? formatDateRange(event.start_date, event.end_date).split('•').slice(1).join('•').trim() : 'TBA'}</span>
              </div>
              <div className="booking-row" style={{ alignItems: 'center' }}>
                <span style={{ color: 'var(--text-muted)' }}>Quantity</span>
                <div className="qty-control">
                  <button type="button" className="qty-btn" aria-label="Decrease quantity" onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1}><Minus size={16} /></button>
                  <span className="qty-value">{qty}</span>
                  <button type="button" className="qty-btn" aria-label="Increase quantity" onClick={() => setQty((q) => Math.min(10, q + 1))} disabled={qty >= 10}><Plus size={16} /></button>
                </div>
              </div>
            </div>

            <div className="booking-total">
              <span>Total</span>
              <span style={{ color: 'var(--primary)', fontSize: 22 }}>{total === 0 ? 'Free' : `₹${total.toLocaleString('en-IN')}`}</span>
            </div>

            <button type="button" className="btn btn-primary btn-block" style={{ marginTop: 18, padding: '14px 20px' }} onClick={handleBooking}>
              {user ? 'Book Now' : 'Sign in to Book'}
            </button>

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
