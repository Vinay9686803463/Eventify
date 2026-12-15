import { useEffect, useMemo, useState } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { Search, MapPin, SlidersHorizontal, X } from 'lucide-react'
import { eventsApi, categoriesApi, favoritesApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import EventCard from '../../components/EventCard'
import EmptyState from '../../components/ui/EmptyState'
import ErrorState from '../../components/ui/ErrorState'
import { EventsGridSkeleton } from '../../components/ui/LoadingSkeleton'
import { normalizeList, getEventStartMs } from '../../utils/eventUtils'

const CATEGORY_OPTIONS = [
  { value: '', label: 'All categories' },
  { value: 'music', label: 'Music' },
  { value: 'technology', label: 'Technology' },
  { value: 'business', label: 'Business' },
  { value: 'sports', label: 'Sports' },
  { value: 'food-drink', label: 'Food & Drink' },
  { value: 'art-culture', label: 'Art & Culture' },
  { value: 'education', label: 'Education' },
  { value: 'health-wellness', label: 'Health & Wellness' },
  { value: 'festivals', label: 'Festivals' },
  { value: 'workshops', label: 'Workshops' },
]

function normalizeEvent(e) {
  if (!e || typeof e !== 'object') return null
  return {
    ...e,
    id: e.id ?? e.event_id ?? e.slug,
    title: e.title || e.name || 'Untitled event',
    start_date: e.start_date || e.start_time || e.date,
    end_date: e.end_date || e.end_time,
    city: e.city || e.venue?.city || e.location_city || '',
    venue_name: e.venue_name || e.venue?.name || '',
    category_name: e.category_name || e.category?.name || e.category || 'Event',
    banner_url: e.banner_url || e.image_url || e.cover_image || e.image || '',
    min_price: e.min_price ?? e.price ?? e.ticket_price ?? null,
    is_free: e.is_free ?? (Number(e.min_price ?? e.price ?? 0) === 0),
  }
}

function matchesDateFilter(event, dateFilter) {
  if (!dateFilter) return true
  const start = event.start_date ? new Date(event.start_date) : null
  if (!start || Number.isNaN(start.getTime())) return dateFilter === 'upcoming'
  const now = new Date()
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const dayEnd = new Date(dayStart); dayEnd.setDate(dayEnd.getDate() + 1)
  if (dateFilter === 'today') return start >= dayStart && start < dayEnd
  if (dateFilter === 'weekend') {
    const day = dayStart.getDay()
    const sat = new Date(dayStart); sat.setDate(dayStart.getDate() + ((6 - day + 7) % 7))
    const mon = new Date(sat); mon.setDate(sat.getDate() + 2)
    return start >= sat && start < mon
  }
  if (dateFilter === 'month') return start.getFullYear() === now.getFullYear() && start.getMonth() === now.getMonth()
  if (dateFilter === 'upcoming') return start >= now
  return true
}

function FiltersForm({ initial, onApply }) {
  const [q, setQ] = useState(initial.q)
  const [city, setCity] = useState(initial.city)
  const [category, setCategory] = useState(initial.category)
  const [date, setDate] = useState(initial.date)
  const [type, setType] = useState(initial.type)
  const [sort, setSort] = useState(initial.sort)
  const [minPrice, setMinPrice] = useState(initial.minPrice || '')
  const [maxPrice, setMaxPrice] = useState(initial.maxPrice || '')

  return (
    <form onSubmit={(e) => { e.preventDefault(); onApply({ q, city, category, date, type, sort, minPrice, maxPrice }) }}>
      <div className="filter-group">
        <label className="filter-group-label" htmlFor="q">Search</label>
        <div className="input-with-icon">
          <Search className="input-icon" />
          <input id="q" className="input" placeholder="Event name or keyword" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      <div className="filter-group">
        <label className="filter-group-label" htmlFor="city">Location</label>
        <div className="input-with-icon">
          <MapPin className="input-icon" />
          <input id="city" className="input" placeholder="City" value={city} onChange={(e) => setCity(e.target.value)} />
        </div>
      </div>
      <div className="filter-group">
        <label className="filter-group-label" htmlFor="category">Category</label>
        <select id="category" className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
          {CATEGORY_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>
      <div className="filter-group">
        <label className="filter-group-label" htmlFor="date">Date</label>
        <select id="date" className="select" value={date} onChange={(e) => setDate(e.target.value)}>
          <option value="">Any time</option>
          <option value="today">Today</option>
          <option value="weekend">This weekend</option>
          <option value="month">This month</option>
          <option value="upcoming">Upcoming</option>
        </select>
      </div>
      <div className="filter-group">
        <label className="filter-group-label" htmlFor="type">Price</label>
        <select id="type" className="select" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">Any price</option>
          <option value="free">Free</option>
          <option value="paid">Paid</option>
        </select>
      </div>
      <div className="filter-group">
        <label className="filter-group-label" htmlFor="min-price">Price range (₹)</label>
        <div style={{ display: 'flex', gap: 8 }}>
          <input id="min-price" className="input" type="number" min="0" placeholder="Min" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} />
          <input id="max-price" className="input" type="number" min="0" placeholder="Max" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} aria-label="Maximum price" />
        </div>
      </div>
      <div className="filter-group">
        <label className="filter-group-label" htmlFor="sort">Sort by</label>
        <select id="sort" className="select" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="date">Date (soonest)</option>
          <option value="price-low">Price (low to high)</option>
          <option value="price-high">Price (high to low)</option>
        </select>
      </div>
      <button type="submit" className="btn btn-primary btn-block">Apply filters</button>
    </form>
  )
}

export default function ExplorePage() {
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const [events, setEvents] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [favorites, setFavorites] = useState({})
  const PAGE_SIZE = 12
  const [visibleState, setVisibleState] = useState({ key: '', count: PAGE_SIZE })
  const [categories, setCategories] = useState([])
  const showCategories = searchParams.get('view') === 'categories'

  const paramsKey = searchParams.toString()
  if (visibleState.key !== paramsKey) {
    setVisibleState({ key: paramsKey, count: PAGE_SIZE })
  }
  const visibleCount = visibleState.key === paramsKey ? visibleState.count : PAGE_SIZE

  useEffect(() => {
    let mounted = true
    categoriesApi.list()
      .then((res) => { if (mounted) setCategories(Array.isArray(res?.data) ? res.data : []) })
      .catch(() => { /* categories are optional; filters still work */ })
    return () => { mounted = false }
  }, [])

  useEffect(() => {
    let mounted = true
    const load = async () => {
      setLoading(true)
      setError('')
      try {
        const params = {}
        const query = searchParams.get('q')
        const city = searchParams.get('city')
        const category = searchParams.get('category')
        const type = searchParams.get('type')
        const sort = searchParams.get('sort')
        if (query) params.q = query
        if (city) params.city = city
        if (category) params.category = category
        if (type === 'free') params.max_price = 0
        if (sort === 'date') { params.sort_by = 'start_datetime'; params.sort_order = 'asc' }
        if (sort === 'price-low') { params.sort_by = 'ticket_price'; params.sort_order = 'asc' }
        if (sort === 'price-high') { params.sort_by = 'ticket_price'; params.sort_order = 'desc' }
        const res = await eventsApi.list(params)
        const list = normalizeList(res?.data).map(normalizeEvent).filter((e) => e && e.title)
        if (mounted) {
          setEvents(list)
          if (user) {
            favoritesApi.list().then((favRes) => {
              if (!mounted) return
              const seeded = {}
              for (const f of normalizeList(favRes?.data)) {
                if (f.event_id != null) seeded[f.event_id] = true
              }
              setFavorites(seeded)
            }).catch(() => {})
          }
        }
      } catch (err) {
        console.warn('Events load failed:', err?.message || err)
        if (mounted) {
          setEvents([])
          const status = err?.response?.status
          const code = err?.response?.data?.code
          if (!err?.response) {
            setError({ type: 'network', message: 'Network error. Please check your connection and make sure the backend is running.' })
          } else if (status === 503 && code === 'database_schema_not_ready') {
            setError({ type: 'schema', message: 'The database schema is not ready yet. Pending migrations need to be applied on the backend before events can be loaded.' })
          } else if (status >= 500) {
            setError({ type: 'server', message: 'The server encountered an internal error while loading events. Please try again.' })
          } else {
            const detail = err?.response?.data?.detail
            setError({ type: 'request', message: typeof detail === 'string' ? detail : 'Could not load events. Please try again.' })
          }
        }
      } finally {
        if (mounted) setLoading(false)
      }
    }
    load()
    return () => { mounted = false }
  }, [searchParams, user])

  const filtered = useMemo(() => {
    let list = [...events]
    const qv = (searchParams.get('q') || '').toLowerCase().trim()
    const cityV = (searchParams.get('city') || '').toLowerCase().trim()
    const catV = (searchParams.get('category') || '').toLowerCase().trim()
    const dateV = searchParams.get('date') || ''
    const typeV = searchParams.get('type') || ''
    const sort = searchParams.get('sort') || 'date'

    if (qv) list = list.filter((e) => [e.title, e.description, e.category_name, e.city, e.venue_name].some((v) => (v || '').toLowerCase().includes(qv)))
    if (cityV) list = list.filter((e) => (e.city || '').toLowerCase().includes(cityV))
    if (catV) list = list.filter((e) => (e.category_name || '').toLowerCase().replace(/&/g, '').replace(/\s+/g, '-').includes(catV) || (e.category_name || '').toLowerCase() === catV)
    if (dateV) list = list.filter((e) => matchesDateFilter(e, dateV))
    if (typeV === 'free') list = list.filter((e) => e.is_free || Number(e.min_price) === 0)
    if (typeV === 'paid') list = list.filter((e) => !e.is_free && Number(e.min_price) > 0)
    const minP = searchParams.get('min_price')
    const maxP = searchParams.get('max_price')
    if (minP) list = list.filter((e) => (Number(e.min_price ?? e.ticket_price) || 0) >= Number(minP))
    if (maxP) list = list.filter((e) => (Number(e.min_price ?? e.ticket_price) || 0) <= Number(maxP))

    if (sort === 'date') list.sort((a, b) => getEventStartMs(a) - getEventStartMs(b))
    if (sort === 'price-low') list.sort((a, b) => (Number(a.min_price) || 0) - (Number(b.min_price) || 0))
    if (sort === 'price-high') list.sort((a, b) => (Number(b.min_price) || 0) - (Number(a.min_price) || 0))
    return list
  }, [events, searchParams])

  const applyFilters = (form) => {
    const next = new URLSearchParams()
    if (form.q.trim()) next.set('q', form.q.trim())
    if (form.city.trim()) next.set('city', form.city.trim())
    if (form.category) next.set('category', form.category)
    if (form.date) next.set('date', form.date)
    if (form.type) next.set('type', form.type)
    if (form.sort && form.sort !== 'date') next.set('sort', form.sort)
    if (form.minPrice) next.set('min_price', String(Number(form.minPrice)))
    if (form.maxPrice) next.set('max_price', String(Number(form.maxPrice)))
    setSearchParams(next)
  }

  const clearFilters = () => {
    const next = new URLSearchParams()
    if (searchParams.get('view') === 'categories') next.set('view', 'categories')
    setSearchParams(next)
  }
  const selectCategory = (slug) => {
    const next = new URLSearchParams(searchParams)
    if (slug) next.set('category', slug)
    else next.delete('category')
    next.delete('view')
    setSearchParams(next)
  }
  const hasFilters = !!(searchParams.get('q') || searchParams.get('city') || searchParams.get('category') || searchParams.get('date') || searchParams.get('type') || searchParams.get('min_price') || searchParams.get('max_price'))
  const activeCategory = searchParams.get('category') || ''
  const toggleFavorite = async (event) => {
    const id = event?.id
    if (id == null) return
    const currentlyFav = !!favorites[id]
    setFavorites((p) => ({ ...p, [id]: !currentlyFav }))
    if (user) {
      try {
        if (currentlyFav) await favoritesApi.remove(id)
        else await favoritesApi.add(id)
      } catch {
        setFavorites((p) => ({ ...p, [id]: currentlyFav }))
      }
    }
  }

  return (
    <div className="section" style={{ paddingTop: 40 }}>
      <div className="container">
        <div style={{ marginBottom: 28 }}>
          <p className="section-kicker">Discover</p>
          <h1 className="section-title">Explore Events</h1>
          <p className="section-subtitle">Find concerts, conferences, workshops, and more — all in one place.</p>
        </div>

        <div style={{ display: 'flex', gap: 10, marginBottom: 20, flexWrap: 'wrap' }}>
          <button type="button" className={`btn ${!showCategories ? 'btn-primary' : 'btn-outline'}`} onClick={() => { const n = new URLSearchParams(searchParams); n.delete('view'); setSearchParams(n) }}>Events</button>
          <button type="button" className={`btn ${showCategories ? 'btn-primary' : 'btn-outline'}`} onClick={() => { const n = new URLSearchParams(searchParams); n.set('view','categories'); setSearchParams(n) }}>Browse categories</button>
          {activeCategory && <span className="badge badge-purple" style={{ alignSelf: 'center' }}>Category: {activeCategory}</span>}
        </div>

        {showCategories && (
          <div className="card" style={{ padding: 20, marginBottom: 24 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 14, flexWrap: 'wrap' }}>
              <h2 style={{ margin: 0, fontSize: 20 }}>Browse by category</h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => selectCategory('')}>All categories</button>
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {(categories.length ? categories : CATEGORY_OPTIONS.filter(o => o.value).map(o => ({ name: o.label, slug: o.value }))).map((c) => {
                const slug = c.slug || c.name?.toLowerCase().replace(/\s+/g,'-')
                const active = activeCategory === slug
                return (
                  <button key={slug} type="button" className={`btn ${active ? 'btn-primary' : 'btn-outline'} btn-sm`} onClick={() => selectCategory(slug)}>
                    {c.name}
                  </button>
                )
              })}
            </div>
            {categories.length === 0 && <p className="muted" style={{ marginTop: 12, fontSize: 13 }}>Showing default categories. Live categories will appear here when the API is available.</p>}
          </div>
        )}

        <div className="explore-layout">
          <aside className="filters-panel">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 18 }}>
              <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8, fontSize: 16 }}><SlidersHorizontal size={18} /> Filters</h2>
              {hasFilters && <button type="button" onClick={clearFilters} style={{ fontSize: 13, color: 'var(--primary)', fontWeight: 600 }}>Clear</button>}
            </div>
            <FiltersForm
              key={paramsKey}
              initial={{
                q: searchParams.get('q') || '',
                city: searchParams.get('city') || '',
                category: searchParams.get('category') || '',
                date: searchParams.get('date') || '',
                type: searchParams.get('type') || '',
                sort: searchParams.get('sort') || 'date',
                minPrice: searchParams.get('min_price') || '',
                maxPrice: searchParams.get('max_price') || '',
              }}
              onApply={applyFilters}
            />
          </aside>

          <div>
            <div className="results-bar">
              <p className="results-count">{loading ? 'Loading events...' : `${filtered.length} ${filtered.length === 1 ? 'event' : 'events'} found`}</p>
              {hasFilters && <button type="button" className="btn btn-ghost btn-sm" onClick={clearFilters}><X size={15} /> Clear filters</button>}
            </div>

            {loading ? (
              <EventsGridSkeleton count={6} />
            ) : error ? (
              <ErrorState
                title={error.type === 'schema' ? 'Database setup required' : error.type === 'network' ? 'Connection problem' : "Couldn't load events"}
                message={error.message}
                onRetry={() => setSearchParams(new URLSearchParams(searchParams))}
              />
            ) : filtered.length === 0 ? (
              <EmptyState
                title={hasFilters ? 'No events match your filters' : 'No events published yet'}
                message={hasFilters ? 'Try adjusting your search, location, or filters to find more events.' : 'When organizers publish events, they’ll appear here. In the meantime, you can create an account and be ready.'}
                action={hasFilters ? <button type="button" className="btn btn-primary" onClick={clearFilters}>Clear filters</button> : <Link to="/register" className="btn btn-primary">Create an account</Link>}
              />
            ) : (
              <>
                <div className="events-grid">
                  {filtered.slice(0, visibleCount).map((event) => (
                    <EventCard key={event.id} event={event} isFavorite={!!favorites[event.id]} onToggleFavorite={toggleFavorite} />
                  ))}
                </div>
                {filtered.length > visibleCount && (
                  <div style={{ textAlign: 'center', marginTop: 28 }}>
                    <button type="button" className="btn btn-outline" onClick={() => setVisibleState((s) => ({ key: paramsKey, count: s.count + PAGE_SIZE }))}>
                      Load more events ({filtered.length - visibleCount} remaining)
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
