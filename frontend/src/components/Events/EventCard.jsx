import { Link } from 'react-router-dom'
import { Calendar, MapPin } from 'lucide-react'

const EventCard = ({ event }) => {
  const isFree = event.is_free || event.price === '0' || event.price === 0 || event.price == null
  const title = event.title || event.name || 'Untitled event'
  const slug = event.slug || event.id || ''
  const date = event.start_date || event.date || 'Date TBA'
  const location = event.location || event.venue_name || 'Location TBA'
  const category = event.category_name || event.category || 'Event'
  const image = event.banner_url || event.image_url || event.image || 'https://images.unsplash.com/photo-1501281668745-f7f57925c3b4?auto=format&fit=crop&w=1200&q=60'

  return (
    <Link
      to={`/event/${slug}`}
      className="group bg-[var(--bg-card)] rounded-2xl overflow-hidden border border-[var(--border)] hover:border-[var(--ac)]/40 transition-all duration-300 block"
    >
      <div className="relative h-52 overflow-hidden">
        <img
          src={image}
          alt={title}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          onError={(e) => { e.currentTarget.src = 'https://images.unsplash.com/photo-1501281668745-f7f57925c3b4?auto=format&fit=crop&w=1200&q=60' }}
        />
        <div className="absolute top-3 left-3">
          <span className="text-xs font-medium bg-black/60 backdrop-blur text-white px-2 py-1 rounded">{category}</span>
        </div>
      </div>
      <div className="p-5">
        <h3 className="text-lg font-semibold mb-2 line-clamp-2">{title}</h3>
        <p className="text-sm text-[var(--fc-muted)] line-clamp-2 mb-4">
          {event.short_description || event.description || 'Details will be available soon.'}
        </p>
        <div className="flex items-center justify-between text-sm">
          <div className="flex items-center gap-2 text-[var(--fc-muted)]">
            <Calendar className="w-4 h-4 text-[var(--ac)]" />
            <span>{date}</span>
          </div>
          <span className="text-[var(--ac)] font-medium">{isFree ? 'Free' : `$${event.price}`}</span>
        </div>
        <div className="mt-3 flex items-center gap-2 text-xs text-[var(--fc-muted)]">
          <MapPin className="w-3.5 h-3.5" />
          <span className="truncate">{location}</span>
        </div>
      </div>
    </Link>
  )
}

export { EventCard }
