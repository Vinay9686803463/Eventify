import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { CheckCircle, Download, Ticket, Calendar, MapPin, ArrowRight, AlertCircle, Receipt } from 'lucide-react'
import { registrationsApi, ticketsApi } from '../../api/client'
import EmptyState from '../../components/ui/EmptyState'
import { formatDateRange, getEventLocation } from '../../utils/eventUtils'

function inr(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  return n === 0 ? 'Free' : `₹${n.toLocaleString('en-IN')}`
}

export default function BookingConfirmationPage() {
  const { registrationId } = useParams()
  const [registration, setRegistration] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [downloadingId, setDownloadingId] = useState(null)
  const [downloadError, setDownloadError] = useState('')

  useEffect(() => {
    let mounted = true
    const load = async () => {
      try {
        const res = await registrationsApi.detail(registrationId)
        if (mounted) setRegistration(res?.data || null)
      } catch {
        if (mounted) {
          setRegistration(null)
          setError('Could not load your booking confirmation. It may have been removed or you may not have access.')
        }
      } finally {
        if (mounted) setLoading(false)
      }
    }
    load()
    return () => { mounted = false }
  }, [registrationId])

  const downloadReceipt = async () => {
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

  const downloadTicket = async (ticketId) => {
    setDownloadError('')
    setDownloadingId(ticketId)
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
      setDownloadError('Ticket download failed. Please try again from My Tickets.')
    } finally {
      setDownloadingId(null)
    }
  }

  if (loading) {
    return (
      <div className="section">
        <div className="container" role="status" aria-label="Loading booking" style={{ maxWidth: 720 }}>
          <div className="skeleton" style={{ height: 320, borderRadius: 20 }} />
        </div>
      </div>
    )
  }

  if (error || !registration) {
    return (
      <div className="section">
        <div className="container">
          <EmptyState
            standalone
            title="Booking not found"
            message={error || 'We could not find this booking.'}
            action={<Link to="/attendee?section=tickets" className="btn btn-primary">Go to My Tickets</Link>}
          />
        </div>
      </div>
    )
  }

  const event = registration.event || {
    title: registration.event_title,
    start_time: registration.event_start_time,
    end_time: registration.event_end_time,
    location: registration.event_location,
  }
  const tickets = registration.tickets || []
  const confirmed = registration.status === 'confirmed'
  const eventOpen = registration.event_status === 'published'
  const canDownload = eventOpen && confirmed && tickets.some(t => t.status === 'issued')
  const heading = !eventOpen
    ? registration.event_status === 'cancelled' ? 'Event cancelled' : 'Event no longer active'
    : confirmed ? 'Booking confirmed!' : registration.status === 'pending' ? 'Booking received' : `Booking ${registration.status}`

  return (
    <div className="section" style={{ paddingTop: 40 }}>
      <div className="container" style={{ maxWidth: 760 }}>
        <div className="detail-card" style={{ textAlign: 'center', padding: '40px 28px' }}>
          <div style={{ width: 72, height: 72, borderRadius: 20, background: '#ECFDF5', color: '#059669', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 18px' }}>
            {eventOpen && confirmed ? <CheckCircle size={34} /> : <AlertCircle size={34} />}
          </div>
          <h1 style={{ fontSize: 30, fontWeight: 800, letterSpacing: '-0.02em', marginBottom: 8 }}>
            {heading}
          </h1>
          <p style={{ color: 'var(--text-muted)', maxWidth: 520, margin: '0 auto', lineHeight: 1.7 }}>
            {!eventOpen ? 'Tickets for this event are no longer valid for entry.'
              : confirmed && !canDownload ? 'No unused tickets remain for this booking.'
              : confirmed
              ? 'Your tickets are ready. Show the QR code on each ticket at entry.'
              : registration.status === 'pending' ? 'Your tickets will appear once payment is confirmed.' : 'This booking is no longer active.'}
          </p>
        </div>

        <div className="detail-card" style={{ marginTop: 20 }}>
          <div className="booking-row">
            <span style={{ color: 'var(--text-muted)' }}>Booking reference</span>
            <span style={{ fontWeight: 700 }}>{registration.registration_number || `#${registration.id}`}</span>
          </div>
          <div className="booking-row">
            <span style={{ color: 'var(--text-muted)' }}>Event</span>
            <span style={{ fontWeight: 600, textAlign: 'right' }}>{event.title || 'Event'}</span>
          </div>
          <div className="booking-row">
            <span style={{ color: 'var(--text-muted)', display: 'flex', gap: 8, alignItems: 'center' }}><Calendar size={15} /> Date &amp; time</span>
            <span style={{ fontWeight: 600, textAlign: 'right' }}>
              {formatDateRange(event.start_datetime || event.start_time, event.end_datetime || event.end_time)}
            </span>
          </div>
          <div className="booking-row">
            <span style={{ color: 'var(--text-muted)', display: 'flex', gap: 8, alignItems: 'center' }}><MapPin size={15} /> Venue</span>
            <span style={{ fontWeight: 600, textAlign: 'right' }}>{getEventLocation(event)}</span>
          </div>
          <div className="booking-row">
            <span style={{ color: 'var(--text-muted)', display: 'flex', gap: 8, alignItems: 'center' }}><Ticket size={15} /> Tickets</span>
            <span style={{ fontWeight: 600 }}>{registration.quantity} × {inr(registration.total_amount != null && registration.quantity ? Number(registration.total_amount) / registration.quantity : 0)}</span>
          </div>
          <div className="booking-row">
            <span style={{ color: 'var(--text-muted)' }}>Payment status</span>
            <span className={`db-badge ${confirmed ? 'green' : 'purple'}`} style={{ textTransform: 'capitalize' }}>
              {confirmed && Number(registration.total_amount) === 0 ? 'Free — confirmed' : registration.status}
            </span>
          </div>
          <div className="booking-total">
            <span>{confirmed ? 'Total paid' : 'Booking amount'}</span>
            <span style={{ color: 'var(--primary)', fontSize: 22 }}>{inr(registration.total_amount)}</span>
          </div>
        </div>

        {tickets.length > 0 && (
          <div className="detail-card" style={{ marginTop: 20 }}>
            <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 6 }}>Your tickets</h2>
            {canDownload && <p style={{ fontSize: 14, color: 'var(--text-muted)', marginBottom: 16 }}>
              Each admission has its own unique QR ticket. Download it now or find it anytime in My Tickets.
            </p>}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {tickets.map((t) => (
                <div key={t.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '14px 16px', border: '1px solid var(--border)', borderRadius: 14, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ fontWeight: 700 }}>{t.ticket_number}</div>
                    <div style={{ fontSize: 13, color: 'var(--text-muted)', textTransform: 'capitalize' }}>Status: {String(t.status || '').replace('_', ' ')}</div>
                  </div>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => downloadTicket(t.id)} disabled={!canDownload || downloadingId === t.id || t.status !== 'issued'} aria-description={t.ticket_number}>
                    <Download size={15} /> {downloadingId === t.id ? 'Preparing…' : 'Download Ticket'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {downloadError && (
          <div className="alert alert-error" role="alert" style={{ marginTop: 16, display: 'flex', gap: 8 }}>
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} /> <span>{downloadError}</span>
          </div>
        )}

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center', marginTop: 28 }}>
          <button type="button" className="btn btn-outline" onClick={downloadReceipt}><Receipt size={16} /> Download Receipt</button>
          <Link to="/attendee?section=tickets" className="btn btn-primary">View My Tickets <ArrowRight size={16} /></Link>
          <Link to="/explore" className="btn btn-outline">Return to Events</Link>
        </div>
      </div>
    </div>
  )
}
