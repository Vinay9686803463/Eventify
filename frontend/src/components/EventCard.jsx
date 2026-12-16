import { Link } from 'react-router-dom'
import { Calendar, MapPin, Heart, ArrowRight } from 'lucide-react'
import { formatEventDate, formatEventTime, formatPrice, getEventImage, getEventLocation, localImages } from '../utils/eventUtils'

export default function EventCard({ event, onToggleFavorite, isFavorite = false, favoriteBusy }) {
  const title = event.title || 'Untitled event'
  const category = event.category?.name || event.category_name || 'Event'
  const image = getEventImage(event)
  const location = getEventLocation(event)
  const date = formatEventDate(event.start_datetime || event.start_date || event.date)
  const time = formatEventTime(event.start_datetime || event.start_date, event.end_datetime || event.end_date)
  const price = formatPrice(event)
  const id = event.id ?? event.slug

  return (
    <article className="event-card">
      <div className="event-card-media">
        <Link to={`/event/${id}`} aria-label={`View ${title}`}>
          <img
            src={image}
            alt={event.banner_alt || `${title} event cover`}
            loading="lazy"
            onError={(e) => { if (!e.currentTarget.dataset.fallback) { e.currentTarget.dataset.fallback = '1'; e.currentTarget.src = localImages.hero } }}
          />
        </Link>
        <div className="event-card-badge">
          <span className="badge badge-white">{category}</span>
        </div>
        <button
          type="button"
          className={`event-card-fav ${isFavorite ? 'active' : ''}`}
          aria-label={isFavorite ? 'Remove from favorites' : 'Save event'}
          aria-pressed={isFavorite}
          aria-disabled={favoriteBusy}
          aria-description={title}
          onClick={(e) => { e.preventDefault(); onToggleFavorite?.(event) }}
        >
          <Heart size={18} />
        </button>
      </div>

      <div className="event-card-body">
        <div>
          <div className="event-card-category">{category}</div>
          <h3 className="event-card-title">
            <Link to={`/event/${id}`}>{title}</Link>
          </h3>
        </div>

        <div className="event-card-meta">
          <div className="meta-row">
            <Calendar size={16} />
            <span>{date}{time ? ` • ${time}` : ''}</span>
          </div>
          <div className="meta-row">
            <MapPin size={16} />
            <span>{location}</span>
          </div>
        </div>

        <div className="event-card-footer">
          <div className="event-price">
            <span className="event-price-label">From</span>
            <span className={`event-price-value ${price === 'Free' ? 'free' : ''}`}>{price}</span>
          </div>
          <Link to={`/event/${id}`} className="btn btn-primary btn-sm">
            Buy Tickets <ArrowRight size={15} />
          </Link>
        </div>
      </div>
    </article>
  )
}
