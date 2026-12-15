import { useParams, useNavigate, Link } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { Loader2, AlertCircle, Calendar, MapPin, User, ArrowLeft } from 'lucide-react'
import Container from '../../components/ui/Container'
import { eventsApi } from '../../api/client'

const EventDetailsPage = () => {
  const { slug } = useParams()
  const [event, setEvent] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const { user } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    let mounted = true
    const fetchEvent = async () => {
      setLoading(true)
      setError('')
      try {
        const res = await eventsApi.detail(slug)
        const data = res?.data?.event || res?.data
        if (mounted) setEvent(data || null)
      } catch (err) {
        console.warn('Event detail fetch failed:', err?.message || err)
        if (mounted) {
          setEvent(null)
          setError('This event could not be loaded. It may not exist yet or the server is unavailable.')
        }
      } finally {
        if (mounted) setLoading(false)
      }
    }
    fetchEvent()
    return () => { mounted = false }
  }, [slug])

  if (loading) {
    return (
      <section className="min-h-[calc(100vh-64px)] flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="w-12 h-12 mx-auto mb-4 animate-spin text-[var(--ac)]" />
          <p className="text-[var(--fc-muted)]">Loading event details...</p>
        </div>
      </section>
    )
  }

  if (!event) {
    return (
      <section className="min-h-[calc(100vh-64px)] flex items-center justify-center px-4">
        <div className="text-center max-w-md">
          <AlertCircle className="w-14 h-14 text-[var(--ac)] mx-auto mb-4" />
          <h2 className="text-2xl font-bold mb-2">Event unavailable</h2>
          <p className="text-[var(--fc-muted)] mb-6">{error || 'The event you requested could not be found.'}</p>
          <Link to="/explore" className="btn btn-primary">Back to Explore</Link>
        </div>
      </section>
    )
  }

  const isFree = event.is_free || event.price === 0 || event.price === '0' || event.price == null
  const ticketsAvailable = (event.available_seats ?? 1) > 0
  const title = event.title || event.name
  const image = event.banner_url || event.image_url || event.image || 'https://images.unsplash.com/photo-1501281668745-f7f57925c3b4?auto=format&fit=crop&w=1600&q=60'

  return (
    <section className="py-10">
      <Container>
        <button onClick={() => navigate(-1)} className="inline-flex items-center gap-2 text-[var(--fc-muted)] hover:text-[var(--fc)] mb-6">
          <ArrowLeft className="w-4 h-4" /> Back
        </button>
        <div className="grid lg:grid-cols-2 gap-10">
          <div>
            <img src={image} alt={title} className="w-full h-80 md:h-[420px] object-cover rounded-2xl border border-[var(--border)]" />
          </div>
          <div>
            <span className="inline-flex items-center px-3 py-1 rounded-full bg-[var(--ac-soft)] text-[var(--ac)] text-sm mb-4">
              {event.category_name || event.category || 'Event'}
            </span>
            <h1 className="text-4xl font-bold mb-4">{title}</h1>
            <div className="flex flex-wrap gap-4 text-sm text-[var(--fc-muted)] mb-6">
              <span className="inline-flex items-center gap-2"><Calendar className="w-4 h-4 text-[var(--ac)]" />{event.start_date || event.date || 'Date TBA'}</span>
              <span className="inline-flex items-center gap-2"><MapPin className="w-4 h-4 text-[var(--ac)]" />{event.location || event.venue_name || 'Location TBA'}</span>
            </div>
            <p className="text-[var(--fc-muted)] leading-relaxed mb-8">
              {event.description || event.short_description || 'No description available yet.'}
            </p>

            <div className="grid grid-cols-3 gap-4 mb-8">
              <div className="bg-[var(--bg-card)] border border-[var(--border)] rounded-xl p-4">
                <div className="text-2xl font-bold">{event.available_seats ?? '—'}</div>
                <div className="text-xs text-[var(--fc-muted)] mt-1">Seats available</div>
              </div>
              <div className="bg-[var(--bg-card)] border border-[var(--border)] rounded-xl p-4">
                <div className="text-2xl font-bold">{event.total_seats ?? '—'}</div>
                <div className="text-xs text-[var(--fc-muted)] mt-1">Total seats</div>
              </div>
              <div className="bg-[var(--bg-card)] border border-[var(--border)] rounded-xl p-4">
                <div className="text-2xl font-bold text-[var(--ac)]">{isFree ? 'Free' : `$${event.price}`}</div>
                <div className="text-xs text-[var(--fc-muted)] mt-1">Price</div>
              </div>
            </div>

            <div className="flex items-center gap-3 pt-6 border-t border-[var(--border)] mb-8">
              <div className="w-10 h-10 rounded-full bg-[var(--bg-card)] border border-[var(--border)] flex items-center justify-center">
                <User className="w-5 h-5 text-[var(--fc-muted)]" />
              </div>
              <div>
                <p className="font-medium">{event.organizer_name || event.organizer || 'Organizer'}</p>
                <p className="text-sm text-[var(--fc-muted)]">Event organizer</p>
              </div>
            </div>

            {!user ? (
              <div className="p-5 bg-[var(--bg-card)] border border-[var(--border)] rounded-xl">
                <p className="text-[var(--fc-muted)] mb-4">Sign in to register for this event.</p>
                <Link to="/login" className="btn btn-primary">Login to register</Link>
              </div>
            ) : ticketsAvailable ? (
              <div className="p-5 bg-[var(--ac-soft)] border border-[var(--ac)]/20 rounded-xl">
                <h3 className="text-lg font-semibold mb-2">Ready to attend?</h3>
                <p className="text-[var(--fc-muted)] mb-4">Registration flow will connect to the backend booking endpoint.</p>
                <button className="btn btn-primary" onClick={() => alert('Registration will be available once the booking flow is connected.')}>
                  Register interest
                </button>
              </div>
            ) : (
              <div className="p-5 bg-[var(--bg-card)] border border-[var(--border)] rounded-xl">
                <h3 className="text-lg font-semibold mb-2">Sold out</h3>
                <p className="text-[var(--fc-muted)]">All tickets for this event are currently taken.</p>
              </div>
            )}
          </div>
        </div>
      </Container>
    </section>
  )
}

export default EventDetailsPage
