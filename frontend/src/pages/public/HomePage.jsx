import { useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { Container, Section, BtnPrimary, BtnSecondary, BtnGhost } from './styles';
import { Search, Layout, Users, Calendar, Star, Folder, Heart, MapPin, Palette } from 'lucide-react';

const HomePage = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.get('q') || '';
  
  useEffect(() => {
    // Update query param when query changes
    const handleInput = (e) => {
      const value = e.target.value;
      if (value) {
        const newParams = new URLSearchParams();
        newParams.set('q', value);
        // We can't really update URL from here without pushing state
        // but we'll use this state for filtering
      }
    };
    return () => {};
  }, []);
  
  // Featured events data - in production this would come from API
  const featuredEvents = [
    {
      id: 1,
      title: 'Tech Conference 2024',
      slug: 'tech-conference-2024',
      category: 'Technology',
      date: 'March 15, 2024',
      location: 'San Francisco, CA',
      price: '$199',
      available: 150,
      total: 200,
      description: 'The premier technology conference bringing together industry leaders and innovators.',
      image: '/assets/hero.png',
    },
    {
      id: 2,
      title: 'Music Festival',
      slug: 'music-festival',
      category: 'Music',
      date: 'April 20, 2024',
      location: 'New York, NY',
      price: 'Free',
      available: 5000,
      total: 5000,
      description: 'A day of live music across multiple stages in the heart of the city.',
      image: '/assets/hero.png',
    },
  ];
  
  const categories = [
    { name: 'All', count: 47, icon: 'Palette' },
    { name: 'Technology', count: 12, icon: 'Socket' },
    { name: 'Music', count: 8, icon: 'Music' },
    { name: 'Sports', count: 6, icon: 'TrendingUp' },
    { name: 'Arts', count: 5, icon: 'Brush' },
  ];
  
  return (
    <section className="min-h-screen bg-background">
      <Container>
        {/* Hero Section */}
        <div className="hero min-h-screen flex items-center justify-center relative">
          <div className="absolute inset-0">
            <div className="bg-gradient-to-b from-[var(--bg)] via-[#16171d] to-[#0d0d0d] absolute inset-0"></div>
          </div>
          
          <div className="relative z-10 text-center max-w-5xl px-4">
            <h1 className="text-5xl md:text-6xl lg:text-7xl font-bold tracking-tight mb-6">
              Manage. Discover. Experience.
            </h1>
            <p className="text-lg md:text-xl text-[var(--fc-muted)] mb-10 max-w-2xl mx-auto">
              The complete platform for event discovery, registration, and management.
            </p>
            
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <BtnPrimary onClick={() => navigate('/login')}>Get Started</BtnPrimary>
              <BtnSecondary>Explore Events</BtnSecondary>
            </div>
          </div>
        </div>
        
        {/* Search and Filters Section */}
        <section className="py-16 md:py-20 bg-[var(--bg-card)] rounded-2xl mb-12">
          <Container>
            <div className="grid md:grid-cols-3 gap-4 max-w-2xl mx-auto">
              <div>
                <Search className="w-8 h-8 mr-2" />
                <input
                  type="text"
                  placeholder="Search events..."
                  className="flex-1 bg-[var(--bg)] border border-[var(--border)] rounded-lg px-3 py-2 focus:outline-none focus:border-[var(--ac)]"
                  defaultValue={query}
                />
              </div>
              <div>
                <SelectPlaceholder label="Category" />
                <select
                  className="bg-[var(--bg)] border border-[var(--border)] rounded-lg px-3 py-2 focus:outline-none focus:border-[var(--ac)] w-full"
                >
                  <option>All Categories</option>
                  <option>Technology</option>
                  <option>Music</option>
                  <option>Sports</option>
                  <option>Arts</option>
                </select>
              </div>
              <div>
                <SelectPlaceholder label="Price" />
                <select
                  className="bg-[var(--bg)] border border-[var(--border)] rounded-lg px-3 py-2 focus:outline-none focus:border-[var(--ac)] w-full"
                >
                  <option>All Prices</option>
                  <option>Free</option>
                  <option>Paid</option>
                </select>
              </div>
            </div>
            
            <div className="mt-6 flex flex-wrap gap-2">
              <BtnGhost variant="outline" size="sm">
                <Calendar className="w-3 h-3 mr-1" />Upcoming
              </BtnGhost>
              <BtnGhost variant="outline" size="sm">
                <Star className="w-3 h-3 mr-1" />Popular
              </BtnGhost>
            </div>
          </Container>
        </section>
        
        {/* Featured Events */}
        <section className="py-12">
          <Container>
            <h2 className="text-3xl font-bold mb-10">Featured Events</h2>
            
            <div className="grid md:grid-cols-2 gap-6">
              {featuredEvents.map((event) => (
                <article
                  key={event.id}
                  className="group bg-[var(--bg-card)] rounded-2xl overflow-hidden hover-shadow-lg transition-${
                    showSidebar ? 'transform' : 'box-shadow'
                  } duration-300"
                >
                  <div className="relative h-64">
                    <img
                      src={event.image}
                      alt={event.title}
                      className="w-full h-full object-cover group-hover:transform group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-[var(--bg)] via-transparent to-transparent p-4">
                      <span className="text-sm font-medium bg-[var(--ac-soft)] text-[var(--ac)] px-2 py-1 rounded">{event.category}</span>
                    </div>
                  </div>
                  <div className="p-5">
                    <h3 className="text-xl font-bold mb-1">{event.title}</h3>
                    <p className="text-[var(--fc-muted)] text-sm mb-3 line-clamp-2">
                      {event.description}
                    </p>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Calendar className="w-3 h-3 text-[var(--ac)] mr-1" />
                        <span>{event.date}</span>
                      </div>
                      <div className="text-right">
                        <span className="text-[var(--ac)] font-medium">{event.price}</span>
                        <span className="text-[var(--fc-muted)] text-xs">/{event.total} tickets</span>
                      </div>
                    </div>
                  </div>
                  <a
                    href={`/event/${event.slug}`}
                    className="mt-3 p-3 bg-[var(--ac-soft)] text-[var(--ac)] text-sm font-medium rounded transition-colors group-hover:bg-[var(--ac)]"
                  >
                    View Details
                  </a>
                </article>
              ))}
            </div>
            
            {featuredEvents.length === 0 && (
              <p className="mt-8 text-[var(--fc-muted)] text-center">
                No featured events at the moment. Check back soon!
              </p>
            )}
          </Container>
        </section>
        
        {/* Categories */}
        <section className="py-12 bg-[var(--bg-card)] rounded-2xl">
          <Container>
            <h2 className="text-3xl font-bold mb-10">Popular Categories</h2>
            <div className="grid md:grid-cols-3 gap-3">
              {categories.map((cat) => (
                <div
                  key={cat.name}
                  className="flex items-center gap-3 px-4 py-3 rounded-full bg-[var(--bg)] hover:bg-[var(--ac-soft)] transition-${
                    showSidebar ? 'transform' : 'background'
                  } duration-300"
                >
                  <svg className="w-5 h-5 text-[var(--ac)]" />
                  <span className="font-medium text-[var(--fc)]">{cat.name}</span>
                  <span className="text-[var(--fc-subtle)] text-sm ml-auto">{cat.count}+ events</span>
                </div>
              ))}
            </div>
          </Container>
        </section>
        
        {/* How it Works */}
        <section className="py-12 bg-[var(--bg-card)] rounded-2xl">
          <Container>
            <h2 className="text-3xl font-bold mb-10">How It Works</h2>
            <div className="grid md:grid-cols-3 gap-8">
              <div className="text-center">
                <div className="w-16 h-16 rounded-lg bg-[var(--ac-soft)] flex items-center justify-center mx-auto mb-4">
                  <Search className="w-8 h-8 text-[var(--ac)]" />
                </div>
                <h3 className="text-xl font-bold mb-3">Search & Discover</h3>
                <p className="text-[var(--fc-muted)] text-sm">
                  Find events by name, category, location, or date.
                </p>
              </div>
              <div className="text-center">
                <div className="w-16 h-16 rounded-lg bg-[var(--ac-soft)] flex items-center justify-center mx-auto mb-4">
                  <Heart className="w-8 h-8 text-[var(--ac)]" />
                </div>
                <h3 className="text-xl font-bold mb-3">Book Tickets</h3>
                <p className="text-[var(--fc-muted)] text-sm">
                  Register in seconds with just a few clicks.
                </p>
              </div>
              <div className="text-center">
                <div className="w-16 h-16 rounded-lg bg-[var(--ac-soft)] flex items-center justify-center mx-auto mb-4">
                  <Calendar className="w-8 h-8 text-[var(--ac)]" />
                </div>
                <h3 className="text-xl font-bold mb-3">Attend & Enjoy</h3>
                <p className="text-[var(--fc-muted)] text-sm">
                  Check in at the event and have a great experience.
                </p>
              </div>
            </div>
          </Container>
        </section>
        
        {/* Organizer CTA */}
        <section className="py-12 bg-gradient-to-b from-[var(--ac-soft)] to-[var(--bg)] rounded-2xl">
          <Container>
            <div className="max-w-2xl mx-auto text-center">
              <h2 className="text-3xl font-bold mb-4">Become an Organizer</h2>
              <p className="text-[var(--fc-muted)] mb-8">
                Create and manage your own events. Reach thousands of attendees 
                across the platform.
              </p>
              <BtnPrimary onClick={() => navigate('/organizer/create')}>
                Create Your First Event
              </BtnPrimary>
            </div>
          </Container>
        </section>
      </div>
    </section>
  );
};

export default HomePage;

// Placeholder component for select inputs
const SelectPlaceholder = ({ label }) => {
  return (
    <div>
      <span className="text-xs text-[var(--fc-subtle)] block mb-1">{label}</span>
      <span className="text-[var(--fc-subtle)] italic">Select</span>
    </div>
  );
};
