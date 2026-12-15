import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, Loader2, CalendarX } from 'lucide-react';
import { EventCard } from './EventCard';
import { fetchEvents } from '../../api/client';

const EventsList = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get('q') || '');

  // Keep input in sync when URL changes externally (e.g., back/forward).
  const qParam = searchParams.get('q') || '';

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const data = await fetchEvents({ q: qParam || undefined });
        const list = Array.isArray(data) ? data : (data?.events || data?.items || []);
        if (mounted) setEvents(list);
      } catch (err) {
        console.warn('Events fetch failed:', err?.message || err);
        if (mounted) {
          // Graceful fallback so homepage/explore still renders
          setEvents([]);
          setError('');
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };
    load();
    return () => {
      mounted = false;
    };
  }, [qParam]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const next = new URLSearchParams(searchParams);
    if (searchQuery) next.set('q', searchQuery);
    else next.delete('q');
    setSearchParams(next, { replace: true });
  };

  if (loading) {
    return (
      <div className="py-16 text-center">
        <Loader2 className="w-10 h-10 mx-auto mb-4 animate-spin text-[var(--ac)]" />
        <p className="text-[var(--fc-muted)]">Loading events...</p>
      </div>
    );
  }

  return (
    <div>
      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3 mb-8">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[var(--fc-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search events..."
            className="w-full bg-[var(--bg-card)] border border-[var(--border)] rounded-lg px-3 py-2 pl-10 focus:outline-none focus:border-[var(--ac)] transition-colors"
          />
        </div>
        <button type="submit" className="px-4 py-2 rounded-md bg-[var(--ac)] text-white font-medium">Search</button>
      </form>

      {error && (
        <div className="mb-6 p-4 rounded-lg border border-red-500/30 text-red-300 bg-red-500/10">
          {error}
        </div>
      )}

      {events.length === 0 ? (
        <div className="py-16 text-center border border-dashed border-[var(--border)] rounded-2xl bg-[var(--bg-card)]/40">
          <CalendarX className="w-12 h-12 mx-auto mb-4 text-[var(--fc-muted)]" />
          <h3 className="text-xl font-semibold mb-2">No events to show yet</h3>
          <p className="text-[var(--fc-muted)] max-w-md mx-auto">
            Events will appear here once organizers publish them. You can still explore the platform and create an account.
          </p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          {events.map((event) => (
            <EventCard key={event.id || event.slug} event={event} />
          ))}
        </div>
      )}
    </div>
  );
};

export default EventsList;
