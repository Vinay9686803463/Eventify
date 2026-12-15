export function EventCardSkeleton() {
  return (
    <div className="event-card skeleton-card" aria-hidden="true">
      <div className="skeleton skeleton-media" />
      <div className="event-card-body">
        <div className="skeleton skeleton-line" style={{ width: '35%' }} />
        <div className="skeleton skeleton-line" style={{ width: '85%', height: 20 }} />
        <div className="skeleton skeleton-line" style={{ width: '65%' }} />
        <div className="skeleton skeleton-line" style={{ width: '50%' }} />
        <div className="event-card-footer">
          <div className="skeleton skeleton-line" style={{ width: 80, height: 24 }} />
          <div className="skeleton skeleton-line" style={{ width: 110, height: 42, borderRadius: 10 }} />
        </div>
      </div>
    </div>
  )
}

export function EventsGridSkeleton({ count = 6 }) {
  return (
    <div className="events-grid">
      {Array.from({ length: count }).map((_, i) => <EventCardSkeleton key={i} />)}
    </div>
  )
}
