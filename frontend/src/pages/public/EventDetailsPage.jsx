import { useParams, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Container } from '../../styles';
import { 
  Loader2, 
  AlertCircle, 
  CheckCircle, 
  XCircle 
} from 'lucide-react';

const EventDetailsPage = () => {
  const { slug } = useParams();
  const [event, setEvent] = useState(null);
  const [loading, setLoading] = useState(true);
  const { user, token } = useAuth();
  const navigate = useNavigate();
  
  useEffect(() => {
    const fetchEvent = async () => {
      setLoading(true);
      try {
        // In production, this would call the API:
        // const response = await api.events.detail(slug);
        // setEvent(response.data.event);
        
        // Mock event data for now
        const mockEvent = {
          id: 1,
          title: 'Tech Conference 2024',
          slug: 'tech-conference-2024',
          category: 'Technology',
          start_date: 'March 15, 2024',
          end_date: 'March 17, 2024',
          location: 'San Francisco, CA',
          venue: 'Moscone Center',
          price: 199,
          is_free: false,
          available_seats: 150,
          total_seats: 200,
          description: 'The premier technology conference bringing together industry leaders and innovators. Join 200+ attendees for workshops, networking, and keynote sessions.',
          image: '/assets/hero.png',
          banner_url: '/assets/hero.png',
          organizer: 'Tech Events Inc.',
          website: 'https://techconf.example.com',
        };
        setEvent(mockEvent);
      } catch (err) {
        setError(true);
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    
    fetchEvent();
  }, [slug]);
  
  if (loading) {
    return (
      <section className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="w-16 h-16 mx-auto mb-4 animate-spin" />
          <p className="text-[var(--fc-muted)]">Loading event details...</p>
        </div>
      </section>
    );
  }
  
  if (!event) {
    return (
      <section className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <AlertCircle className="w-16 h-16 text-[var(--ac)] mx-auto mb-4" />
          <h3 className="text-xl font-medium">Event not found</h3>
          <p className="text-[var(--fc-muted)]">The event you requested could not be found.</p>
          <BtnPrimary onClick={() => navigate('/explore')}>Go Back</BtnPrimary>
        </div>
      </section>
    );
  }
  
  const isFree = event.is_free || event.price === 0 || event.price === '0';
  const ticketsAvailable = event.available_seats > 0;
  
  return (
    <section className="py-12 bg-background">
      <Container>
        <div className="grid lg:grid-cols-2 gap-12">
          {/* Event Image */}
          <div>
            <img
              src={event.banner_url || event.image}
              alt={event.title}
              className="w-full h-80 object-cover rounded-xl mb-6"
            />
            <div className="flex items-center gap-2 text-sm text-[var(--fc-muted)]">
              <Calendar className="w-3 h-3" /> {event.start_date}
              - {event.end_date}
              <span className="mx-2">•</span>
              {event.location}
            </div>
          </div>
          
          {/* Event Details */}
          <div>
            <h1 className="text-4xl font-bold mb-4">{event.title}</h1>
            
            {/* Badge */}
            <div className="inline-flex items-center gap-2 mb-6 px-3 py-1 rounded bg-[var(--ac-soft)] text-[var(--ac)] text-sm">
              <svg className="w-3 h-3" />
              <span>{event.category}</span>
            </div>
            
            {/* Stats */}
            <div className="grid grid-cols-3 gap-4 mb-8">
              <div>
                <div className="text-3xl font-bold" available_seats={event.available_seats}>
                  {event.available_seats}
                </div>
                <div className="text-[var(--fc-muted)] text-sm">Seats Available</div>
              </div>
              <div>
                <div className="text-3xl font-bold" total_seats={event.total_seats}>
                  {event.total_seats}
                </div>
                <div className="text-[var(--fc-muted)] text-sm">Total Tickets</div>
              </div>
              <div>
                <div className="text-3xl font-bold price">{isFree ? 'Free' : `$${event.price}`}</div>
                <div className="text-[var(--fc-muted)] text-sm">Price</div>
              </div>
            </div>
            
            {/* Description */}
            <p className="text-[var(--fc-muted)] text-lg line-clamp-4 mb-8">
              {event.description}
            </p>
            
            {/* Organizer & Action */}
            <div className="flex items-center gap-3 pt-6 border-t border-[var(--border)]">
              <div className="w-10 h-10 rounded-full bg-[var(--bg)] flex items-center justify-center flex-shrink-0">
                <User className="w-5 h-5" />
              </div>
              <div>
                <p className="font-medium">{event.organizer}</p>
                <p className="text-sm text-[var(--fc-muted)]">Organizer</p>
              </div>
            </div>
            
            {/* Registration Form */}
            {!user && (
              <div className="mt-8">
                <BtnPrimary onClick={() => navigate('/login')}>
                  Register/Login to Book
                </BtnPrimary>
              </div>
            )}
            
            {user && ticketsAvailable && (
              <div className="mt-8 p-6 bg-[var(--ac-soft)] rounded-2xl">
                <h3 className="text-xl font-bold mb-4">Register for This Event</h3>
                <p className="text-[var(--fc-muted)] mb-4">
                  {event.available_seats} seats available out of {event.total_seats}
                </p>
                <BtnPrimary onClick={() => navigate(`/register/${event.id}`)}>
                  Book Now
                </BtnPrimary>
              </div>
            )}
            
            {user && !ticketsAvailable && (
              <div className="mt-8 p-6 bg-[var(--bg)] rounded-2xl">
                <h3 className="text-xl font-bold mb-3">Event Sold Out</h3>
                <p className="text-[var(--fc-muted)] mb-4">
                  Unfortunately, all tickets for this event have been sold. 
                  Would you like to join the waitlist?
                </p>
                <BtnSecondary onClick={() => navigate(`/event/${event.slug}/waitlist`)}>
                  Join Waitlist
                </BtnSecondary>
              </div>
            )}
            
            {!ticketsAvailable && !user && (
              <div className="mt-8 p-6 bg-[var(--bg)] rounded-2xl">
                <h3 className="text-xl font-bold mb-3">Event Sold Out</h3>
                <p className="text-[var(--fc-muted)] mb-4">
                  All tickets have been sold for this event.
                </p>
              </div>
            )}
          </div>
        </div>
      </Container>
    </section>
  );
};

export default EventDetailsPage;
