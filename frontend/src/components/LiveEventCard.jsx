import { Link } from 'react-router-dom'
import { MapPin, Clock, ArrowRight } from 'lucide-react'
import { formatEventTime, getEventImage, getEventLocation } from '../utils/eventUtils'

export default function LiveEventCard({ event }) {
  const title = event.title || 'Untitled event'
  const image = getEventImage(event)
  const location = getEventLocation(event)
  const endTime = event.end_date ? formatEventTime(event.end_date) : null
  const id = event.id ?? event.slug

  return (
    <article className="live-card">
      <div className="live-card-media">
        <Link to={`/event/${id}`} aria-label={`View ${title}`}>
          <img src={image} alt={event.banner_alt || `${title} event cover`} loading="lazy" />
        </Link>
        <span className="live-badge"><span className="live-dot" /> LIVE NOW</span>
      </div>
      <div className="live-card-body">
        <div>
          <p className="event-card-category" style={{ marginBottom: 6 }}>
            {event.category?.name || event.category_name || 'Event'}
          </p>
          <h3 className="event-card-title">
            <Link to={`/event/${id}`}>{title}</Link>
          </h3>
        </div>
        <div className="event-card-meta">
          <div className="meta-row">
            <MapPin size={16} />
            <span>{location}</span>
          </div>
          {endTime && (
            <div className="meta-row">
              <Clock size={16} />
              <span>Ends at {endTime}</span>
            </div>
          )}
        </div>
        <div className="live-card-footer">
          <Link to={`/event/${id}`} className="btn btn-outline btn-sm">
            View Event <ArrowRight size={15} />
          </Link>
        </div>
      </div>
    </article>
  )
}
