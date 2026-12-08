import { useEffect, useState } from 'react';
import { useSearchParams, useLocation, useNavigate } from 'react-router-dom';
import { EventCard, EventCardPlaceholder } from './EventCard';
import { Search, Calendar, Sun, Moon, Loader2, AlertCircle } from 'lucide-react';

const EventsList = ({ showSidebar = false }) => {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  
  // Initial fetch - in production this would be an API call
  useEffect(() => {
    // Simulate API fetch
    const fetchEvents = async () => {
      setLoading(true);
      try {
        // In a real app, this would be: 
        // const response = await api.events.list({ q: searchQuery });
        // setEvents(response.data.events);
        // For now, use mock data or empty state
        
        // Check if we have any events data
        const storedEvents = localStorage.getItem('events_mock');
        if (storedEvents) {
          setEvents(JSON.parse(storedEvents));
        }
      } catch (err) {
        setError('Failed to load events');
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    
    fetchEvents();
    
    // Listen for window events (in real app, would use event bus)
    const handleStorage = () => {
      fetchEvents();
    };
    window.addEventListener('storage', handleStorage);
    
    return () => {
      window.removeEventListener('storage', handleStorage);
    };
  }, [searchQuery]);
  
  // Search input handler
  const handleSearch = (e) => {
    setSearchQuery(e.target.value);
  };
  
  const handleSubmit = () => {
    setSearchParams.set('q', searchQuery);
    const newUrl = `${window.location.pathname}?${searchParams.toString()}`;
    navigate(newUrl, { replace: true });
  };
  
  // If no events loaded, show placeholder
  if (loading && events.length === 0) {
    return (
      <section className="py-12">
        <Container>
          <div className="text-center py-16">
            <Loader2 className="w-12 h-12 mx-auto mb-4 animate-spin" />
            <h3 className="text-xl font-medium mb-2">Loading events...</h3>
            <p className="text-[var(--fc-muted)]">Please wait while we fetch events.</p>
          </div>
        </Container>
      </section>
    );
  }
  
  if (events.length === 0) {
    return (
      <section className="py-12">
        <Container>
          <EventCardPlaceholder count={3} />
        </Container>
      </section>
    );
  }
  
  return (
    <section className="py-12">
      <Container>
        <div className="flex flex-col sm:flex-row gap-3 mb-6">
          <Search className="w-8 h-8 mr-2" />
          <input
            type="text"
            value={searchQuery}
            onChange={handleSearch}
            placeholder="Search events or browse categories..."
            className="flex-1 bg-[var(--bg)] border border-[var(--border)] rounded-lg px-3 py-2 focus:outline-none focus:border-[var(--ac)] transition-colors"
            disabled={loading}
          />
          <BtnGhost variant="outline" size="sm" onClick={handleSubmit} disabled={loading}>
            <Search className="w-3 h-3 mr-1" />Search
          </BtnGhost>
        </div>
        
        <div className="grid md:grid-cols-2 gap-6">
          {events.map((event) => (
            <EventCard
              key={event.id}
              event={event}
              showSidebar={showSidebar}
            />
          ))}
          {events.length < 6 && <EventCardPlaceholder count={3 - events.length} />}
        </div>
      </Container>
    </section>
  );
};

export default EventsList;
