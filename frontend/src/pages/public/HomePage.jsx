import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Search, MapPin, Calendar, Music, Cpu, UtensilsCrossed, Sparkles,
  CalendarDays, Tag, Building2, Radio, ArrowRight, Mic2, Briefcase,
  Trophy, Palette, GraduationCap, HeartPulse, PartyPopper, Wrench
} from 'lucide-react'
import { eventsApi, categoriesApi, favoritesApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import EventCard from '../../components/EventCard'
import LiveEventCard from '../../components/LiveEventCard'
import CategoryCard from '../../components/CategoryCard'
import EmptyState from '../../components/ui/EmptyState'
import { EventsGridSkeleton } from '../../components/ui/LoadingSkeleton'
import { isEventLive, isUpcoming, normalizeList, getEventStartMs } from '../../utils/eventUtils'
import heroImage from '../../assets/images/hero-concert.jpg'

const quickFilters = [
  { label: 'Today', icon: CalendarDays, action: { date: 'today' } },
  { label: 'This Weekend', icon: Sparkles, action: { date: 'weekend' } },
  { label: 'This Month', icon: Calendar, action: { date: 'month' } },
  { label: 'Music', icon: Music, action: { category: 'music' } },
  { label: 'Technology', icon: Cpu, action: { category: 'technology' } },
  { label: 'Food', icon: UtensilsCrossed, action: { category: 'food-drink' } },
]

const categoryDefs = [
  { name: 'Music', icon: Music, slug: 'music' },
  { name: 'Technology', icon: Cpu, slug: 'technology' },
  { name: 'Business', icon: Briefcase, slug: 'business' },
  { name: 'Sports', icon: Trophy, slug: 'sports' },
  { name: 'Food & Drink', icon: UtensilsCrossed, slug: 'food-drink' },
  { name: 'Art & Culture', icon: Palette, slug: 'art-culture' },
  { name: 'Education', icon: GraduationCap, slug: 'education' },
  { name: 'Health & Wellness', icon: HeartPulse, slug: 'health-wellness' },
  { name: 'Festivals', icon: PartyPopper, slug: 'festivals' },
  { name: 'Workshops', icon: Wrench, slug: 'workshops' },
]

function normalizeEvent(e) {
  if (!e || typeof e !== 'object') return null
  return {
    ...e,
    id: e.id ?? e.event_id ?? e.slug,
    title: e.title || e.name,
    start_date: e.start_date || e.start_time || e.date,
    end_date: e.end_date || e.end_time,
    city: e.city || e.venue?.city || e.location_city || '',
    venue_name: e.venue_name || e.venue?.name || '',
    category_name: e.category_name || e.category?.name || e.category || 'Event',
    banner_url: e.banner_url || e.image_url || e.cover_image || e.image || '',
    min_price: e.min_price ?? e.price ?? e.ticket_price ?? null,
  }
}

export default function HomePage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [events, setEvents] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadNotice, setLoadNotice] = useState('')
  const [apiCategoryCount, setApiCategoryCount] = useState(null)
  const [dataReady, setDataReady] = useState(false)
  const [favorites, setFavorites] = useState({})

  const [search, setSearch] = useState('')
  const [city, setCity] = useState('')
  const [category, setCategory] = useState('')
  const [activeQuick, setActiveQuick] = useState('')

  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let mounted = true
    const loadEvents = async () => {
      setLoading(true)
      setLoadNotice('')
      try {
        const [eventsRes, categoriesRes, favRes] = await Promise.allSettled([
          eventsApi.list({ status: 'published', page_size: 100 }),
          categoriesApi.list(),
          user ? favoritesApi.list() : Promise.resolve(null),
        ])
        if (favRes.status === 'fulfilled' && favRes.value?.data) {
          const seeded = {}
          for (const f of normalizeList(favRes.value.data)) {
            if (f.event_id != null) seeded[f.event_id] = true
          }
          setFavorites(seeded)
        }
        if (!mounted) return
        setDataReady(true)
        if (eventsRes.status === 'fulfilled') {
          const list = normalizeList(eventsRes.value?.data).map(normalizeEvent).filter((e) => e && e.title)
          setEvents(list)
        } else {
          console.warn('Failed to load events:', eventsRes.reason?.message || eventsRes.reason)
          setEvents([])
          const status = eventsRes.reason?.response?.status
          setLoadNotice(
            status === 503
              ? 'Live event data is temporarily unavailable because the database setup is not ready.'
              : 'Live event data could not be loaded right now. Please try again.'
          )
        }
        if (categoriesRes.status === 'fulfilled') {
          const cats = categoriesRes.value?.data
          if (Array.isArray(cats)) setApiCategoryCount(cats.length)
        }
      } finally {
        if (mounted) setLoading(false)
      }
    }
    loadEvents()
    return () => { mounted = false }
  }, [user, reloadKey])

  const realEvents = events
  const displayEvents = events

  const liveEvents = useMemo(() => realEvents.filter((e) => isEventLive(e)), [realEvents])
  const upcoming = useMemo(() => {
    const source = displayEvents.filter((e) => isUpcoming(e) || !e.start_date)
    return [...source].sort((a, b) => getEventStartMs(a) - getEventStartMs(b))
  }, [displayEvents])

  const featured = useMemo(() => upcoming.slice(0, 6), [upcoming])
  const upcomingPreview = useMemo(() => upcoming.slice(0, 6), [upcoming])

  const stats = useMemo(() => {
    const source = realEvents.length > 0 ? realEvents : []
    const cities = new Set(source.map((e) => (e.city || '').trim()).filter(Boolean))
    const cats = new Set(source.map((e) => (e.category_name || '').trim()).filter(Boolean))
    return {
      total: realEvents.length,
      categories: apiCategoryCount ?? cats.size,
      cities: cities.size,
      live: liveEvents.length,
      hasReal: realEvents.length > 0,
    }
  }, [realEvents, liveEvents, apiCategoryCount])

  const categoryCards = useMemo(() => {
    const counts = {}
    for (const e of realEvents) {
      const name = (e.category_name || '').trim()
      if (!name) continue
      counts[name.toLowerCase()] = (counts[name.toLowerCase()] || 0) + 1
    }
    return categoryDefs.map((c) => ({ ...c, count: counts[c.slug] ?? counts[c.name.toLowerCase()] ?? 0 }))
  }, [realEvents])

  const handleSearch = (e) => {
    e?.preventDefault()
    const params = new URLSearchParams()
    if (search.trim()) params.set('q', search.trim())
    if (city.trim()) params.set('city', city.trim())
    if (category) params.set('category', category)
    navigate(`/explore${params.toString() ? `?${params.toString()}` : ''}`)
  }

  const handleQuickFilter = (f) => {
    setActiveQuick(f.label)
    const params = new URLSearchParams()
    if (f.action.category) { setCategory(f.action.category); params.set('category', f.action.category) }
    if (f.action.date) params.set('date', f.action.date)
    navigate(`/explore?${params.toString()}`)
  }

  const toggleFavorite = async (event) => {
    const id = event?.id
    if (id === undefined || id === null) return
    const currentlyFav = !!favorites[id]
    setFavorites((prev) => ({ ...prev, [id]: !currentlyFav }))
    if (user) {
      try {
        if (currentlyFav) await favoritesApi.remove(id)
        else await favoritesApi.add(id)
      } catch {
        setFavorites((prev) => ({ ...prev, [id]: currentlyFav }))
      }
    }
  }

  return (
    <>
      {/* HERO */}
      <section className="hero">
        <img className="hero-bg" src={heroImage} alt="Audience enjoying a live event with colorful stage lighting" />
        <div className="hero-overlay" />
        <div className="hero-content">
          <p className="hero-kicker"><Sparkles size={14} /> Discover experiences that matter</p>
          <h1 className="hero-title">
            What's happening
            <span className="text-gradient"> this week?</span>
          </h1>
          <p className="hero-subtitle">
            Discover concerts, workshops, conferences, festivals and unforgettable experiences near you.
          </p>

          <div className="quick-filters" aria-label="Quick filters">
            {quickFilters.map((f) => {
              const Icon = f.icon
              return (
                <button
                  key={f.label}
                  type="button"
                  className={`quick-filter-btn ${activeQuick === f.label ? 'active' : ''}`}
                  onClick={() => handleQuickFilter(f)}
                >
                  <Icon size={15} /> {f.label}
                </button>
              )
            })}
          </div>

          <form className="search-bar" onSubmit={handleSearch} role="search">
            <div className="search-field">
              <Search className="input-icon" />
              <input
                className="input"
                type="text"
                placeholder="Search events, artists or venues"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search events, artists or venues"
              />
            </div>
            <div className="search-field">
              <MapPin className="input-icon" />
              <input
                className="input"
                type="text"
                placeholder="City or location"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                aria-label="City or location"
              />
            </div>
            <div className="search-field">
              <Tag className="input-icon" />
              <select className="select" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
                <option value="">All categories</option>
                {categoryDefs.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
              </select>
            </div>
            <button type="submit" className="btn btn-primary search-submit">
              <Search size={18} /> Search
            </button>
          </form>
        </div>
      </section>

      {/* STATS */}
      <section className="stats-strip" aria-label="Platform statistics">
        <div className="container">
          <div className="stats-grid">
            <div className="stat-item">
              <div className="stat-icon"><CalendarDays size={22} /></div>
              <div>
                <div className="stat-value">{dataReady ? stats.total : '—'}</div>
                <div className="stat-label">Published events</div>
              </div>
            </div>
            <div className="stat-item">
              <div className="stat-icon"><Tag size={22} /></div>
              <div>
                <div className="stat-value">{dataReady && stats.hasReal ? stats.categories : categoryDefs.length}</div>
                <div className="stat-label">{dataReady && stats.hasReal ? 'Event categories' : 'Categories to explore'}</div>
              </div>
            </div>
            <div className="stat-item">
              <div className="stat-icon"><Building2 size={22} /></div>
              <div>
                <div className="stat-value">{dataReady ? stats.cities : '—'}</div>
                <div className="stat-label">Cities</div>
              </div>
            </div>
            <div className="stat-item">
              <div className="stat-icon"><Radio size={22} /></div>
              <div>
                <div className="stat-value">{dataReady ? stats.live : '—'}</div>
                <div className="stat-label">Happening now</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* HAPPENING NOW */}
      <section className="section section-white">
        <div className="container">
          <div className="section-header">
            <div>
              <p className="section-kicker">
                <span style={{ width: 8, height: 8, borderRadius: 999, background: '#DC2626', display: 'inline-block', boxShadow: '0 0 0 4px rgba(220,38,38,0.12)' }} />
                Happening Now
              </p>
              <h2 className="section-title">Live right now</h2>
              <p className="section-subtitle">
                {liveEvents.length > 0
                  ? `${liveEvents.length} ${liveEvents.length === 1 ? 'event is' : 'events are'} happening right now.`
                  : 'There are no live events at the moment. Check back soon or explore upcoming experiences.'}
              </p>
            </div>
            <Link to="/explore?date=today" className="btn btn-outline">See what’s on <ArrowRight size={16} /></Link>
          </div>

          {loading ? (
            <EventsGridSkeleton count={3} />
          ) : liveEvents.length > 0 ? (
            <div className="events-grid">
              {liveEvents.slice(0, 3).map((event) => <LiveEventCard key={event.id} event={event} />)}
            </div>
          ) : (
            <EmptyState
              icon={Radio}
              title="No live events right now"
              message="When an event is currently in progress, it will appear here with a live badge."
              action={<Link to="/explore" className="btn btn-primary">Explore upcoming events</Link>}
            />
          )}
        </div>
      </section>

      {/* FEATURED / UPCOMING */}
      <section className="section section-lavender" id="featured">
        <div className="container">
          <div className="section-header">
            <div>
              <p className="section-kicker">✨ Don't miss out</p>
              <h2 className="section-title">Featured Events</h2>
              <p className="section-subtitle">Discover popular events and experiences worth planning for.</p>
              {loadNotice && (
                <p style={{ marginTop: 10, fontSize: 13, color: '#B45309', fontWeight: 500 }}>
                  {loadNotice}{' '}
                  <button type="button" onClick={() => setReloadKey((k) => k + 1)} disabled={loading} style={{ color: 'var(--primary)', fontWeight: 700, textDecoration: 'underline' }}>
                    {loading ? 'Retrying…' : 'Try again'}
                  </button>
                </p>
              )}
            </div>
            <Link to="/explore" className="btn btn-outline">See More Events <ArrowRight size={16} /></Link>
          </div>

          {loading ? (
            <EventsGridSkeleton count={6} />
          ) : featured.length > 0 ? (
            <div className="events-grid">
              {featured.map((event) => (
                <EventCard
                  key={event.id}
                  event={event}
                  isFavorite={!!favorites[event.id]}
                  onToggleFavorite={toggleFavorite}
                />
              ))}
            </div>
          ) : (
            <EmptyState
              icon={CalendarDays}
              title="No featured events yet"
              message="Published events will show up here once organizers create them."
              action={<Link to="/register" className="btn btn-primary">Create an event</Link>}
            />
          )}
        </div>
      </section>

      {/* UPCOMING EVENTS */}
      <section className="section section-white">
        <div className="container">
          <div className="section-header">
            <div>
              <p className="section-kicker">Plan ahead</p>
              <h2 className="section-title">Upcoming Events</h2>
              <p className="section-subtitle">Browse what’s coming next and book your spot before it fills up.</p>
            </div>
            <div className="filters-row">
              <Link to="/explore?date=today" className="filter-pill">Today</Link>
              <Link to="/explore?date=weekend" className="filter-pill">This weekend</Link>
              <Link to="/explore?type=free" className="filter-pill">Free</Link>
            </div>
          </div>

          {loading ? (
            <EventsGridSkeleton count={3} />
          ) : upcomingPreview.length > 0 ? (
            <div className="events-grid">
              {upcomingPreview.slice(0, 3).map((event) => (
                <EventCard
                  key={`upcoming-${event.id}`}
                  event={event}
                  isFavorite={!!favorites[event.id]}
                  onToggleFavorite={toggleFavorite}
                />
              ))}
            </div>
          ) : (
            <EmptyState
              icon={Calendar}
              title="No upcoming events"
              message="There are no upcoming events to show yet. New events will appear here when they’re published."
            />
          )}
        </div>
      </section>

      {/* CATEGORIES */}
      <section className="section section-lavender" id="categories">
        <div className="container">
          <div className="section-header">
            <div>
              <p className="section-kicker">Browse by category</p>
              <h2 className="section-title">Find your kind of event</h2>
              <p className="section-subtitle">From music nights to tech meetups — pick a category and jump right in.</p>
            </div>
          </div>
          <div className="categories-grid">
            {categoryCards.map((cat) => (
              <CategoryCard
                key={cat.slug}
                icon={cat.icon}
                name={cat.name}
                count={stats.hasReal ? cat.count : undefined}
                onClick={() => navigate(`/explore?category=${encodeURIComponent(cat.slug)}`)}
              />
            ))}
          </div>
        </div>
      </section>

      {/* ABOUT / VALUE */}
      <section className="section section-white" id="about">
        <div className="container">
          <div className="section-header" style={{ alignItems: 'flex-start' }}>
            <div>
              <p className="section-kicker">Why Eventify</p>
              <h2 className="section-title">Everything you need for great events</h2>
              <p className="section-subtitle">A simple, reliable platform for discovering experiences and managing events end to end.</p>
            </div>
          </div>
          <div className="about-grid">
            <div className="about-card">
              <div className="about-icon"><Search size={22} /></div>
              <h3>Discover easily</h3>
              <p>Find events by category, city, and date with a clean search experience built for speed.</p>
            </div>
            <div className="about-card">
              <div className="about-icon"><CalendarDays size={22} /></div>
              <h3>Book with confidence</h3>
              <p>Clear event details, transparent pricing, and a smooth path from discovery to registration.</p>
            </div>
            <div className="about-card">
              <div className="about-icon"><Mic2 size={22} /></div>
              <h3>Built for organizers</h3>
              <p>Create and manage events, track registrations, and bring your audience together in one place.</p>
            </div>
          </div>
        </div>
      </section>

      {/* ORGANIZER CTA */}
      <section className="cta-section">
        <div className="container">
          <div className="cta-card">
            <div className="cta-content">
              <p className="cta-kicker">For organizers</p>
              <h2 className="cta-title">Make your next event unforgettable.</h2>
              <p className="cta-text">Create, manage and promote your events with Eventify. Reach the right audience and handle registrations with ease.</p>
            </div>
            <div className="cta-actions">
              <Link to="/register" className="btn btn-white" style={{ padding: '14px 28px', fontSize: 16 }}>
                Create an Event <ArrowRight size={18} />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  )
}
