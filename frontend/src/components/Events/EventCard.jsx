import { Link } from 'react-router-dom';
import { Calendar, MapPin, Ticket, Heart } from 'lucide-react';

const EventCard = ({ event, showSidebar = false }) => {
  const isFree = event.is_free || event.price === '0' || event.price === 0;
  const priceClass = isFree ? 'var(--ac)' : 'var(--accent-blue)';
  
  return (
    <Link
      to={`/event/${event.slug}`}
      className="group bg-[var(--bg-card)] rounded-2xl overflow-hidden hover-shadow-lg transition-all duration-300"
    >
      <div className="relative h-64">
        <img
          src={event.banner_url || event.image || '/assets/hero.png'}
          alt={event.title}
          className="w-full h-full object-cover group-hover:transform group-hover:scale-105 transition-transform duration-500"
        />
        <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-[var(--bg)] via-transparent to-transparent p-4">
          <span className="text-xs font-medium bg-[var(--ac-soft)] text-[var(--ac)] px-2 py-1 rounded">{event.category_name}</span>
        </div>
      </div>
      <div className="p-5">
        <h3 className="text-lg font-bold mb-1 line-clamp-2">{event.title}</h3>
        <p className="text-sm text-[var(--fc-muted)] line-clamp-2 mb-4">
          {event.short_description || event.description || 'An upcoming event.'}
        </p>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Calendar className="w-3 h-3 text-[var(--ac)] mr-1" />
            <span className="text-sm text-[var(--fc)]">{event.start_date}</span>
          </div>
          <div className="text-right">
            <span className={priceClass} font-medium>
              {event.price_display || (isFree ? 'Free' : `$${event.price}`)}
            </span>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <MapPin className="w-3 h-3 text-[var(--fc-muted)] mr-1" />
            <span className="text-xs text-[var(--fc-subtle)]">
              {event.location || 'Location TBD'}
            </span>
          </div>
          <div className="text-right">
            <span className="text-[var(--ac)] font-medium">
              {event.available_seats} seats left
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
};

// Placeholder when no events
const EventCardPlaceholder = ({ count = 3 }) => {
  const placeholders = Array.from({ length: count }, (_, i) => ({ 
    id: i + 1, 
    title: `Event ${i + 1}`, 
    slug: `event-${i + 1}`,
    category_name: 'Category',
    start_date: 'Mar 15',
    price: 'Free',
    location: 'Location',
    available_seats: 100,
  }));
  
  return (
    <div className="grid md:grid-cols-2 gap-6">
      {placeholders.map((event) => (
        <article key={event.id} className="border rounded-xl p-6 bg-[var(--bg)]">
          <h3 className="text-lg font-medium mb-2">{event.title}</h3>
          <p className="text-sm text-[var(--fc-muted)] mb-4">{event.description || 'An upcoming event.'}</p>
          <div className="flex items-center gap-2 text-sm">
            <Calendar className="w-3 h-3 text-[var(--fc-muted)] mr-1" />
            <span>{event.start_date}</span>
          </div>
          <div className="mt-3 pt-3 border-t border-[var(--border)]">
            <span className="text-[var(--ac)] font-medium">Free</span>
            <span className="text-[var(--fc-subtle)] ml-2">/{event.available_seats} seats</span>
          </div>
        </article>
      ))}
    </div>
  );
};

export { EventCard, EventCardPlaceholder };
