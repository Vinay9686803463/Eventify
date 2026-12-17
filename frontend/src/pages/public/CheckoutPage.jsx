import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowLeft, Calendar, MapPin, Ticket, User, Mail, ShieldCheck,
  AlertCircle, Loader2, CreditCard, XCircle, CheckCircle,
} from 'lucide-react'
import { eventsApi, registrationsApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import EmptyState from '../../components/ui/EmptyState'
import {
  formatDateRange, getEventImage, getEventLocation, normalizeEvent, normalizeList,
} from '../../utils/eventUtils'

function inr(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  return n === 0 ? 'Free' : `₹${n.toLocaleString('en-IN')}`
}

export default function CheckoutPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { user } = useAuth()

  const [eventId] = useState(location.state?.eventId ?? null)
  const [ticketTypeId, setTicketTypeId] = useState(location.state?.ticketTypeId ?? null)
  const [quantity, setQuantity] = useState(location.state?.quantity ?? 1)

  const [event, setEvent] = useState(null)
  const [ticketTypes, setTicketTypes] = useState([])
  const [loading, setLoading] = useState(Boolean(location.state?.eventId))
  const [error, setError] = useState('')
  const [processing, setProcessing] = useState('')
  const [payError, setPayError] = useState('')

  useEffect(() => {
    if (!eventId) return
    let mounted = true
    const load = async () => {
      setLoading(true)
      setError('')
      try {
        const [eventRes, typesRes, stock] = await Promise.all([
          eventsApi.detail(eventId),
          eventsApi.ticketTypes(eventId),
          eventsApi.availability(eventId),
        ])
        if (!mounted) return
        if (!stock.data.is_registration_open) {
          setError('Registration is closed. Return to the event page for current availability.')
          return
        }
        const data = eventRes?.data?.event || eventRes?.data
        setEvent({ ...normalizeEvent(data), available_seats: stock.data.available_seats })
        const types = typesRes ? normalizeList(typesRes?.data) : []
        setTicketTypes(types)
        setTicketTypeId(current => current ?? types.find(t => t.remaining !== 0)?.id ?? null)
      } catch {
        if (mounted) setError('Could not load checkout details. Please return to the event page and try again.')
      } finally {
        if (mounted) setLoading(false)
      }
    }
    load()
    return () => { mounted = false }
  }, [eventId])

  const selectedType = useMemo(
    () => ticketTypes.find((t) => t.id === ticketTypeId) || null,
    [ticketTypes, ticketTypeId]
  )
  const unitPrice = selectedType ? Number(selectedType.price) || 0 : Number(event?.ticket_price ?? 0) || 0
  const estimatedTotal = unitPrice * quantity
  const maxQuantity = Math.min(20, event?.available_seats ?? 20, selectedType?.remaining ?? 20)
  const invalidOrder = quantity < 1 || quantity > maxQuantity || !Number.isInteger(quantity) ||
    (!selectedType && (ticketTypeId != null || ticketTypes.length > 0))

  const createRegistration = async () => {
    const payload = { quantity }
    if (ticketTypeId != null) payload.ticket_type_id = ticketTypeId
    const res = await eventsApi.register(event.id, payload)
    return res?.data
  }

  const finishWithOutcome = async (outcome) => {
    setPayError('')
    setProcessing(outcome === 'success' ? 'Processing demo payment…' : 'Cancelling pending booking…')
    try {
      const registration = await createRegistration()
      if (!registration?.id) throw new Error('Booking could not be created.')
      if (registration.status === 'confirmed') {
        // Free registration (or already-confirmed): straight to confirmation.
        navigate(`/booking-confirmation/${registration.id}`, { replace: true })
        return
      }
      const paid = await registrationsApi.payDemo(registration.id, outcome)
      const result = paid?.data
      if (outcome === 'success' && result?.status === 'confirmed') {
        navigate(`/booking-confirmation/${result.id}`, { replace: true })
      } else if (outcome === 'success') {
        setPayError('Payment could not be confirmed. Please try again or return to the event page.')
      } else {
        setPayError('Demo payment did not complete. No tickets were issued and your seats were released. You can try again.')
      }
    } catch (err) {
      const msg = err?.response?.data?.detail
      setPayError(typeof msg === 'string' ? msg : 'Something went wrong while processing. Please try again.')
    } finally {
      setProcessing('')
    }
  }

  if (!user) {
    return (
      <div className="section">
        <div className="container">
          <EmptyState
            standalone
            title="Sign in required"
            message="Please sign in to complete your booking."
            action={<Link to="/login" className="btn btn-primary">Sign In</Link>}
          />
        </div>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="section">
        <div className="container" role="status" aria-label="Loading checkout" style={{ maxWidth: 760 }}>
          <div className="skeleton" style={{ height: 220, borderRadius: 20, marginBottom: 20 }} />
          <div className="skeleton skeleton-line" style={{ width: '50%', height: 24 }} />
        </div>
      </div>
    )
  }

  if (!eventId || error || !event) {
    return (
      <div className="section">
        <div className="container">
          <EmptyState
            standalone
            title="Unable to load checkout"
            message={error || (!eventId ? 'No event selected. Please choose tickets from the event page first.' : 'Please return to the event page and select your tickets again.')}
            action={<Link to="/explore" className="btn btn-primary">Browse events</Link>}
          />
        </div>
      </div>
    )
  }

  return (
    <div className="section" style={{ paddingTop: 32 }}>
      <div className="container" style={{ maxWidth: 980 }}>
        <button type="button" className="btn btn-ghost" style={{ paddingLeft: 0, marginBottom: 16 }} onClick={() => navigate(-1)}>
          <ArrowLeft size={18} /> Back to event
        </button>

        <h1 style={{ fontSize: 32, fontWeight: 800, letterSpacing: '-0.02em', marginBottom: 24 }}>Checkout</h1>

        <div className="detail-layout">
          <div>
            <div className="detail-card" style={{ marginBottom: 20 }}>
              <div className="checkout-event">
                <img
                  src={getEventImage(event)}
                  alt={event.title}
                  style={{ width: 160, height: 120, objectFit: 'cover', borderRadius: 14, flexShrink: 0 }}
                />
                <div style={{ minWidth: 0 }}>
                  <span className="badge badge-purple" style={{ marginBottom: 8 }}>{event.category_name}</span>
                  <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>{event.title}</h2>
                  <p style={{ color: 'var(--text-muted)', fontSize: 14, display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                    <Calendar size={15} /> {formatDateRange(event.start_date, event.end_date)}
                  </p>
                  <p style={{ color: 'var(--text-muted)', fontSize: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <MapPin size={15} /> {getEventLocation(event)}
                  </p>
                </div>
              </div>
            </div>

            <div className="detail-card" style={{ marginBottom: 20 }}>
              <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 14 }}>Your details</h2>
              <div style={{ display: 'grid', gap: 14 }}>
                <div>
                  <span className="field-label" style={{ display: 'flex', alignItems: 'center', gap: 8 }}><User size={15} /> Full name</span>
                  <div className="input" style={{ background: 'var(--bg-soft)' }}>{user.full_name || '—'}</div>
                </div>
                <div>
                  <span className="field-label" style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Mail size={15} /> Email</span>
                  <div className="input" style={{ background: 'var(--bg-soft)' }}>{user.email || '—'}</div>
                </div>
                <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                  Tickets will be issued to your Eventify account ({user.email}).
                </p>
              </div>
            </div>

            <div className="detail-card">
              <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 10 }}>
                <CreditCard size={19} style={{ color: 'var(--primary)' }} /> Demo payment
              </h2>
              <div className="alert alert-info" style={{ marginBottom: 16 }}>
                This is a <strong>simulated payment</strong> for demonstration. No real money will be charged and no card, CVV, UPI or banking details are collected.
              </div>

              {payError && (
                <div className="alert alert-error" role="alert" style={{ marginBottom: 16, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                  <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{payError}</span>
                </div>
              )}

              {invalidOrder && <p role="alert">Check your ticket selection and quantity. Up to {maxQuantity} tickets are available.</p>}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <button type="button" className="btn btn-primary btn-block" style={{ padding: '14px 20px' }} onClick={() => finishWithOutcome('success')} disabled={!!processing || invalidOrder}>
                  {processing === 'Processing demo payment…' ? <><Loader2 size={17} className="animate-spin" /> Processing…</> : <><CheckCircle size={17} /> Complete Payment — {inr(estimatedTotal)} (Demo)</>}
                </button>
                <button type="button" className="btn btn-outline btn-block" onClick={() => finishWithOutcome('failed')} disabled={!!processing || invalidOrder}>
                  <XCircle size={17} /> Simulate failed payment
                </button>
                <button type="button" className="btn btn-ghost btn-block" onClick={() => navigate(`/event/${event.id}`)} disabled={!!processing}>
                  Cancel and return to event
                </button>
              </div>
            </div>
          </div>

          <aside className="booking-card">
            <p style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 12 }}>Order summary</p>

            <label className="field-label" htmlFor="co-type">Ticket type</label>
            {ticketTypes.length > 0 ? (
              <select
                id="co-type"
                disabled={!!processing}
                className="select"
                value={ticketTypeId ?? ''}
                onChange={(e) => setTicketTypeId(Number(e.target.value))}
                style={{ marginBottom: 16 }}
              >
                {ticketTypes.map((t) => (
                  <option key={t.id} disabled={t.remaining === 0} value={t.id}>{t.name} — {t.remaining === 0 ? 'Sold out' : inr(t.price)}</option>
                ))}
              </select>
            ) : (
              <p style={{ marginBottom: 16, fontSize: 14, color: 'var(--text-muted)' }}>General Admission</p>
            )}

            <label className="field-label" htmlFor="co-qty">Quantity</label>
            <input
              id="co-qty"
              className="input"
              type="number"
              min={1}
              max={maxQuantity}
              disabled={!!processing}
              value={quantity}
              onChange={(e) => setQuantity(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
              style={{ marginBottom: 8 }}
            />
            <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 16 }}>Max 20 per booking (server-enforced).</p>

            <div className="booking-row">
              <span style={{ color: 'var(--text-muted)', display: 'flex', gap: 8, alignItems: 'center' }}><Ticket size={15} /> {selectedType?.name || 'General Admission'} × {quantity}</span>
              <span style={{ fontWeight: 600 }}>{inr(estimatedTotal)}</span>
            </div>
            <div className="booking-row">
              <span style={{ color: 'var(--text-muted)' }}>Fees</span>
              <span style={{ fontWeight: 600 }}>Free (demo)</span>
            </div>

            <div className="booking-total">
              <span>Total</span>
              <span style={{ color: 'var(--primary)', fontSize: 22 }}>{inr(estimatedTotal)}</span>
            </div>

            <p style={{ marginTop: 14, fontSize: 12, color: 'var(--text-muted)', display: 'flex', gap: 8, alignItems: 'flex-start', lineHeight: 1.6 }}>
              <ShieldCheck size={15} style={{ flexShrink: 0, marginTop: 1, color: '#059669' }} />
              Final total and availability are calculated by the server. Seats are reserved only when your booking is created.
            </p>
          </aside>
        </div>
      </div>
    </div>
  )
}
