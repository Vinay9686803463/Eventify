import heroConcert from '../assets/images/hero-concert.jpg'
import techImg from '../assets/images/event-tech.jpg'
import musicImg from '../assets/images/event-music.jpg'
import businessImg from '../assets/images/event-business.jpg'
import foodImg from '../assets/images/event-food.jpg'
import workshopImg from '../assets/images/event-workshop.jpg'
import sportsImg from '../assets/images/event-sports.jpg'

const fallbackByCategory = {
  music: musicImg,
  concert: musicImg,
  technology: techImg,
  tech: techImg,
  business: businessImg,
  conference: businessImg,
  food: foodImg,
  'food & drink': foodImg,
  workshop: workshopImg,
  education: workshopImg,
  sports: sportsImg,
  festival: musicImg,
}

export const localImages = {
  hero: heroConcert,
  tech: techImg,
  music: musicImg,
  business: businessImg,
  food: foodImg,
  workshop: workshopImg,
  sports: sportsImg,
}

export function getEventImage(event) {
  const direct = event?.banner_url || event?.image_url || event?.cover_image || event?.image
  if (typeof direct === 'string' && direct.trim()) return direct
  const cat = (event?.category?.name || event?.category_name || event?.category || '').toString().toLowerCase().trim()
  return fallbackByCategory[cat] || heroConcert
}

export function getEventLocation(event) {
  const venue = event?.venue?.name || event?.venue_name
  const city = event?.venue?.city || event?.city || event?.location
  const parts = [venue, city].filter(Boolean)
  if (parts.length) return parts.join(', ')
  if (typeof event?.location === 'string' && event.location.trim()) return event.location
  return 'Location to be announced'
}

export function formatEventDate(value) {
  if (!value) return 'Date to be announced'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return String(value)
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function formatEventTime(start, end) {
  const fmt = (v) => {
    if (!v) return null
    const d = new Date(v)
    if (Number.isNaN(d.getTime())) return null
    return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true })
  }
  const s = fmt(start)
  const e = fmt(end)
  if (s && e) return `${s} - ${e}`
  return s || e || ''
}

export function formatDateRange(start, end) {
  if (!start) return 'Date to be announced'
  const s = new Date(start)
  if (Number.isNaN(s.getTime())) return String(start)
  const date = s.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })
  const time = formatEventTime(start, end)
  return time ? `${date} • ${time}` : date
}

export function formatPrice(event) {
  if (event?.is_free === true) return 'Free'
  const raw = event?.min_price ?? event?.price ?? event?.ticket_price
  if (raw === 0 || raw === '0') return 'Free'
  if (raw === null || raw === undefined || raw === '') return 'Free'
  const num = Number(raw)
  if (Number.isFinite(num)) {
    if (num === 0) return 'Free'
    return `₹${num.toLocaleString('en-IN')}`
  }
  return String(raw)
}

export function isEventLive(event, now = new Date()) {
  const start = event?.start_date ? new Date(event.start_date) : null
  const end = event?.end_date ? new Date(event.end_date) : null
  if (!start || Number.isNaN(start.getTime())) return false
  if (end && !Number.isNaN(end.getTime())) return start <= now && now <= end
  // If no end date, consider live only within 6 hours of start
  const sixHours = 6 * 60 * 60 * 1000
  return start <= now && now.getTime() - start.getTime() <= sixHours
}

export function isUpcoming(event, now = new Date()) {
  const start = event?.start_date ? new Date(event.start_date) : null
  if (!start || Number.isNaN(start.getTime())) return true
  return start >= now
}

export function getEventStartMs(event) {
  const d = event?.start_date ? new Date(event.start_date) : null
  return d && !Number.isNaN(d.getTime()) ? d.getTime() : Number.MAX_SAFE_INTEGER
}

export function normalizeList(data) {
  if (Array.isArray(data)) return data
  if (Array.isArray(data?.events)) return data.events
  if (Array.isArray(data?.items)) return data.items
  if (Array.isArray(data?.results)) return data.results
  return []
}

export function safeText(v, fallback = '') {
  if (v === null || v === undefined) return fallback
  const s = String(v).trim()
  return s || fallback
}
