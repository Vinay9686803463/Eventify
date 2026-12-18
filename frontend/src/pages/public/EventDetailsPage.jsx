import { useEffect, useMemo, useState } from 'react'
import { useParams, Link, useLocation, useNavigate } from 'react-router-dom'
import {
  Calendar, MapPin, Clock, ArrowLeft, Heart, Share2, User, Tag,
  Minus, Plus, ShieldCheck, Ticket, AlertCircle, Loader2,
  CalendarPlus, Star,
} from 'lucide-react'
import { eventsApi, reviewsApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import AuthLink from '../../components/AuthLink'
import useFavorites from './useFavorites'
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

function icsStamp(date) {
  return new Date(date).toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z'
}

function downloadIcs(event) {
  if (!event?.start_date) return
  const location = getEventLocation(event)
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Eventify//Events//EN',
    'BEGIN:VEVENT',
    `UID:event-${event.id}@eventify`,
    `DTSTAMP:${icsStamp(new Date())}`,
    `DTSTART:${icsStamp(event.start_date)}`,
    `DTEND:${icsStamp(event.end_date || event.start_date)}`,
    `SUMMARY:${String(event.title || 'Eventify event').replace(/,/g, '\\,')}`,
    `LOCATION:${location.replace(/,/g, '\\,')}`,
    `DESCRIPTION:${String(event.description || '').replace(/\n/g, '\\n').replace(/,/g, '\\,')}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `event-${event.id}.ics`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

function Stars({ value }) {
  return (
    <span role="img" aria-label={`Rated ${value} out of 5`} style={{ display: 'inline-flex', gap: 2 }}>
      {[1, 2, 3, 4, 5].map((s) => (
        <Star key={s} size={15} color={s <= Math.round(value) ? 'var(--warning)' : 'var(--text-muted)'} fill={s <= Math.round(value) ? 'currentColor' : 'none'} />
      ))}
    </span>
  )
}

function ReviewsSection({ event, user }) {
  const [reviews, setReviews] = useState([])
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(true)
  const [rating, setRating] = useState(5)
  const [loadFailed, setLoadFailed] = useState(false)
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    if (!event?.id) return
    let mounted = true
    const load = async () => {
      try {
        const [listRes, sumRes] = await Promise.allSettled([
          reviewsApi.list(event.id),
          reviewsApi.summary(event.id),
        ])
        if (!mounted) return
        setLoadFailed(listRes.status === 'rejected')
        if (listRes.status === 'fulfilled') setReviews(normalizeList(listRes.value?.data))
        if (sumRes.status === 'fulfilled') setSummary(sumRes.value?.data || null)
      } finally {
        if (mounted) setLoading(false)
      }
    }
    load()
    return () => { mounted = false }
  }, [event?.id, refreshKey])

  const myReview = user ? reviews.find((r) => r.user_id === user.id) : null

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      if (myReview && editing) {
        await reviewsApi.update(event.id, myReview.id, { rating, comment: comment.trim() || null })
      } else {
        await reviewsApi.create(event.id, { rating, comment: comment.trim() || null })
      }
      setEditing(false)
      setComment('')
      setRating(5)
      setRefreshKey((k) => k + 1)
    } catch (err) {
      const msg = err?.response?.data?.detail || 'Could not save your review.'
      setError(typeof msg === 'string' ? msg : 'Could not save your review.')
    } finally {
      setBusy(false)
    }
  }

  const removeMine = async () => {
    if (!myReview) return
    try {
      await reviewsApi.remove(event.id, myReview.id)
      setEditing(false)
      setRefreshKey((k) => k + 1)
    } catch (err) {
      const msg = err?.response?.data?.detail || 'Could not delete your review.'
      setError(typeof msg === 'string' ? msg : 'Could not delete your review.')
    }
  }

  return (
    <div className="detail-card" style={{ marginTop: 20 }}>
      <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 6 }}>Reviews</h2>
      {summary && (
        <p style={{ color: 'var(--text-muted)', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Stars value={summary.average_rating || 0} />
          <span>
            {summary.average_rating != null ? `${summary.average_rating} average` : 'No ratings yet'}
            {' '}· {summary.review_count} review(s)
          </span>
        </p>
      )}

      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {loading ? (
        <div className="skeleton skeleton-line" role="status" aria-label="Loading reviews" style={{ width: '70%', height: 18 }} />
      ) : loadFailed ? (
        <div className="alert alert-error" role="alert">Could not load reviews. <button type="button" onClick={() => { setLoading(true); setRefreshKey(k => k + 1) }}>Retry</button></div>
      ) : reviews.length === 0 ? (
        <p style={{ color: 'var(--text-muted)' }}>No reviews yet. Attendees with a confirmed booking can share the first one.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 20 }}>
          {reviews.map((r) => (
            <div key={r.id} style={{ borderBottom: '1px solid var(--border-light)', paddingBottom: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <Stars value={r.rating} />
                <strong>{r.user_name || 'Attendee'}</strong>
                <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>{r.created_at ? formatEventDate(r.created_at) : ''}</span>
                {user && r.user_id === user.id && (
                  <>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setRating(r.rating); setComment(r.comment || ''); setEditing(true) }}>Edit</button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={removeMine}>Delete</button>
                  </>
                )}
              </div>
              {r.comment && <p style={{ color: 'var(--text-muted)', marginTop: 6, lineHeight: 1.7 }}>{r.comment}</p>}
            </div>
          ))}
        </div>
      )}

      {user && !loading && !loadFailed && (!myReview || editing) && (
        <form onSubmit={submit} style={{ display: 'grid', gap: 12, borderTop: '1px solid var(--border-light)', paddingTop: 18 }}>
          <p style={{ fontWeight: 600 }}>{editing ? 'Edit your review' : 'Write a review'}</p>
          <div>
            <span className="field-label">Your rating</span>
            <div style={{ display: 'flex', gap: 4 }} role="radiogroup" aria-label="Rating">
              {[1, 2, 3, 4, 5].map((s) => (
                <label className="rating-option" key={s}>
                  <input type="radio" name="rating" value={s} checked={rating === s}
                    aria-label={`${s} star${s > 1 ? 's' : ''}`} onChange={() => setRating(s)} />
                  <Star size={22} color={s <= rating ? 'var(--warning)' : 'var(--text-muted)'} fill={s <= rating ? 'currentColor' : 'none'} />
                </label>
              ))}
            </div>
          </div>
          <div>
            <label className="field-label" htmlFor="review-comment">Review (optional)</label>
            <textarea id="review-comment" className="input" rows={3} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="How was the event?" />
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save review' : 'Post review'}</button>
            {editing && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(false)}>Cancel</button>}
          </div>
          {!myReview && (
            <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>Only attendees with a confirmed booking can review. The server checks eligibility.</p>
          )}
        </form>
      )}
      {!user && (
        <p style={{ color: 'var(--text-muted)', fontSize: 14 }}>
          <AuthLink to="/login" style={{ color: 'var(--primary)', fontWeight: 600 }}>Sign in</AuthLink> with a booked account to write a review.
        </p>
      )}
    </div>
  )
}

export default function EventDetailsPage() {
  const { id } = useParams()
  const from = useLocation()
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
  const { favorites, favoriteBusy, favoriteError, toggleFavorite } = useFavorites()
  const fav = !!favorites[event?.id]

  const [selectedTypeId, setSelectedTypeId] = useState(null)
  const [availability, setAvailability] = useState(null)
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
        const [res, stock] = await Promise.all([
          eventsApi.ticketTypes(event.id), eventsApi.availability(event.id),
        ])
        const types = normalizeList(res?.data).filter((t) => t.is_active !== false)
        if (!mounted) return
        setAvailability(stock.data)
        setTicketTypes(types)
        setQuantity(1)
        if (types.length > 0) {
          const firstAvailable = types.find((t) => t.remaining !== 0)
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
  }, [event?.id, user?.id])

  const selectedType = useMemo(
    () => ticketTypes.find((t) => t.id === selectedTypeId) || null,
    [ticketTypes, selectedTypeId]
  )

  const seats = availability?.available_seats ?? event?.available_seats
  const typeRemaining = selectedType?.remaining ?? selectedType?.quantity
  const maxQty = Math.min(MAX_QTY, typeRemaining ?? MAX_QTY, seats ?? MAX_QTY)
  const clampedQty = Math.max(1, Math.min(quantity, Math.max(1, maxQty)))
  const unitPrice = selectedType ? Number(selectedType.price) || 0
    : Number(event?.ticket_price ?? event?.min_price ?? 0) || 0
  const estimatedTotal = unitPrice * clampedQty
  const isSoldOut = maxQty <= 0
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
    navigate('/login', { state: { from } })
  }

  const toggleWaitlist = async () => {
    if (!user) return requireLogin()
    setBusy(true)
    setActionError('')
    try {
      if (availability.on_waitlist) await eventsApi.leaveWaitlist(event.id)
      else await eventsApi.joinWaitlist(event.id)
      setAvailability((await eventsApi.availability(event.id)).data)
    } catch (err) {
      const detail = err.response?.data?.detail
      setActionError(typeof detail === 'string' ? detail : 'Could not update the waitlist. Please refresh.')
    } finally {
      setBusy(false)
    }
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
        <div className="container" role="status" aria-label="Loading event">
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
            standalone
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
                <button type="button" className="icon-btn" aria-label="Save event" aria-pressed={fav} aria-disabled={favoriteBusy(event.id)} onClick={() => toggleFavorite(event)} style={fav ? { color: 'var(--danger)', borderColor: 'currentColor' } : undefined}>
                  <Heart size={18} fill={fav ? 'currentColor' : 'none'} />
                </button>
                <button type="button" className="icon-btn" aria-label="Share event" onClick={handleShare}>
                  <Share2 size={18} />
                </button>
                <button type="button" className="icon-btn" aria-label="Add to calendar (.ics)" onClick={() => downloadIcs(event)}>
                  <CalendarPlus size={18} />
                </button>
              </div>
            </div>

            {favoriteError && <div className="alert alert-error" role="alert">{favoriteError}</div>}
            {notice && <div className="alert alert-info" role="status" style={{ marginTop: 20 }}>{notice}</div>}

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
                    {availability?.is_registration_open === false ? 'Registration closed' : isSoldOut
                      ? 'Sold out'
                      : seats != null
                        ? `${seats} seats available`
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

            <ReviewsSection event={event} user={user} />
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
              <div className="alert alert-error" role="alert" style={{ marginTop: 20, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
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
                        disabled={t.remaining === 0}
                        style={{
                          textAlign: 'left', width: '100%', padding: '12px 14px', borderRadius: 12,
                          border: `1px solid ${selected ? 'var(--primary)' : 'var(--border)'}`,
                          background: selected ? 'var(--lavender)' : 'var(--surface)',
                          display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12,
                        }}
                      >
                        <span>
                          <span style={{ display: 'block', fontWeight: 600, fontSize: 15 }}>{t.name}</span>
                          {t.description && <span style={{ display: 'block', fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>{t.description}</span>}
                        </span>
                        <span style={{ fontWeight: 700, color: Number(t.price) === 0 ? 'var(--success)' : 'var(--text)', whiteSpace: 'nowrap' }}>
                          {t.remaining === 0 ? 'Sold out' : inr(t.price)}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            ) : availability?.requires_ticket_type ? (
              <p style={{ marginTop: 16 }}>No ticket types are on sale right now.</p>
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
                  <button type="button" className="qty-btn" aria-label="Decrease quantity" onClick={() => setQuantity(clampedQty - 1)} disabled={clampedQty <= 1}><Minus size={16} /></button>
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
              <div className="alert alert-error" role="alert" style={{ marginBottom: 14, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{actionError}</span>
              </div>
            )}

            {!typesLoading && !typesError && (availability?.waitlist_enabled || availability?.on_waitlist) && (
              <>
                {availability.on_waitlist && <p role="status">You’re on the waitlist. Check Notifications for updates.</p>}
                <button type="button" className="btn btn-outline btn-block" onClick={toggleWaitlist} disabled={busy}>
                  {availability.on_waitlist ? 'Leave waitlist' : user ? 'Join waitlist' : 'Sign in to join waitlist'}
                </button>
              </>
            )}
            {typesError || availability?.is_registration_open === false ? (
              <button type="button" className="btn btn-secondary btn-block" disabled>
                {typesError ? 'Tickets unavailable' : 'Registration closed'}
              </button>
            ) : isSoldOut ? (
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
                New to Eventify? <AuthLink to="/register" style={{ color: 'var(--primary)', fontWeight: 600 }}>Create an account</AuthLink>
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
