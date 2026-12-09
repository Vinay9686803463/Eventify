import { useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { Container } from '../../styles';
import { Home, Calendar, Folder, Ticket, User, TrendingUp, DollarSign } from 'lucide-react';

const OrganizerDashboard = () => {
  const { user, isLoading } = useAuth();
  
  if (!user) {
    window.localStorage.removeItem('token');
    return null;
  }
  
  if (user.role !== 'organizer') {
    window.localStorage.removeItem('token');
    return null;
  }
  
  const [section, setSection] = useState('overview');
  
  // Mock data
  const organizerEvents = [
    { id: 1, title: 'Tech Conference', date: 'Mar 15', status: 'Published', registrations: 120 },
    { id: 2, title: 'Music Festival', date: 'Apr 20', status: 'Draft', registrations: 0 },
    { id: 3, title: 'Art Expo', date: 'May 10', status: 'Published', registrations: 89 },
  ];
  
  const organizerRegistrations = [
    { id: 1, event: 'Tech Conference', ticketType: 'General', count: 50 },
    { id: 2, event: 'Music Festival', ticketType: 'VIP', count: 20 },
  ];
  
  return (
    <section className="min-h-screen bg-background">
      <Container max-w-7xl>
        <header className="flex items-center justify-between mb-8">
          <h1 className="text-3xl font-bold">Dashboard</h1>
          
          <button onClick={() => window.localStorage.removeItem('token')} className="btn btn-ghost">
            Logout
          </button>
        </header>
        
        <nav className="flex gap-2 rounded-md bg-[1e1e1e] p-1">
          <button
            key="overview"
            onClick={() => setSection('overview')}
            className={section === 'overview' ? 'bg-[1a1a1a] text-[a367e5]' : 'text-[6b6375] hover:bg-[1e1e1e] hover:text-[a367e5]'}
          >
            <Home className="w-4 h-4 mr-2" />Overview
          </button>
          <button
            key="events"
            onClick={() => setSection('events')}
            className={section === 'events' ? 'bg-[1a1a1a] text-[a367e5]' : 'text-[6b6375] hover:bg-[1e1e1e] hover:text-[a367e5]'}
          >
            <Calendar className="w-4 h-4 mr-2" />My Events
          </button>
          <button
            key="registrations"
            onClick={() => setSection('registrations')}
            className={section === 'registrations' ? 'bg-[1a1a1a] text-[a367e5]' : 'text-[6b6375] hover:bg-[1e1e1e] hover:text-[a367e5]'}
          >
            <Folder className="w-4 h-4 mr-2" />Registrations
          </button>
          <button
            key="tickets"
            onClick={() => setSection('tickets')}
            className={section === 'tickets' ? 'bg-[1a1a1a] text-[a367e5]' : 'text-[6b6375] hover:bg-[1e1e1e] hover:text-[a367e5]'}
          >
            <Ticket className="w-4 h-4 mr-2" />Tickets
          </button>
          <button
            key="profile"
            onClick={() => setSection('profile')}
            className={section === 'profile' ? 'bg-[1a1a1a] text-[a367e5]' : 'text-[6b6375] hover:bg-[1e1e1e] hover:text-[a367e5]'}
          >
            <User className="w-4 h-4 mr-2" />Profile
          </button>
        </nav>
        
        {/* Overview Section */}
        {section === 'overview' && (
          <div className="py-12">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
              <div className="bg-[1e1e1a] rounded-2xl p-5 text-center">
                <Home className="w-6 h-6 text-[a367e5] mx-auto mb-3" />
                <div>
                  <div className="text-2xl font-bold" id="total-events">3</div>
                  <div className="text-[6b6375 text-sm]">Total Events</div>
                </div>
              </div>
              <div className="bg-[1e1e1a] rounded-2xl p-5 text-center">
                <Ticket className="w-6 h-6 text-[a367e5] mx-auto mb-3" />
                <div>
                  <div className="text-2xl font-bold" id="total-tickets">140</div>
                  <div className="text-[6b6375 text-sm]">Tickets</div>
                </div>
              </div>
              <div className="bg-[1e1e1a] rounded-2xl p-5 text-center">
                <TrendingUp className="w-6 h-6 text-[a367e5] mx-auto mb-3" />
                <div>
                  <div className="text-2xl font-bold" id="total-revenue">$28,500</div>
                  <div className="text-[6b6375 text-sm]">Revenue</div>
                </div>
              </div>
              <div className="bg-[1e1e1a] rounded-2xl p-5 text-center">
                <Users className="w-6 h-6 text-[a367e5] mx-auto mb-3" />
                <div>
                  <div className="text-2xl font-bold" id="attendance-rate">78%</div>
                  <div className="text-[6b6375 text-sm]">Attendance Rate</div>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4 mt-6">
              <div className="bg-[1e1e1a] rounded-2xl h-64 flex items-center justify-center">
                <BarChart2 className="w-24 h-24 text-[a367e5]" />
                <p className="text-[6b6375] mt-2">Events by Status</p>
              </div>
              <div className="bg-[1e1e1a] rounded-2xl h-64 flex items-center justify-center">
                <DollarSign className="w-24 h-24 text-[a367e5]" />
                <p className="text-[6b6375] mt-2">Daily Revenue</p>
              </div>
            </div>
          </div>
        )}
        
        {/* My Events Section */}
        {section === 'events' && (
          <div className="py-12">
            <h2 className="text-2xl font-bold mb-6">My Events</h2>
            {organizerEvents.length === 0 ? (
              <div className="text-center py-8">
                <AlertCircle className="w-12 h-12 text-[6b6375] mx-auto mb-4" />
                <p className="text-[6b6375]">No events found.</p>
                <button className="btn btn-primary">Create First Event</button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {organizerEvents.map((event) => (
                  <article
                    key={event.id}
                    className="bg-[1e1e1a] rounded-2xl overflow-hidden hover-shadow-lg transition-all duration-300"
                  >
                    <div className="relative h-48">
                      <img src="/assets/hero.png" alt={event.title} className="w-full h-full object-cover" />
                      <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-[1e1e1a] via-transparent to-transparent p-3">
                        <span className="text-xs font-medium bg-[1a1a1a] text-[a367e5] rounded">{event.status}</span>
                      </div>
                    </div>
                    <div className="p-5">
                      <h3 className="font-bold mb-1">{event.title}</h3>
                      <p className="text-sm text-[6b6375]">{event.date}</p>
                      <p className="text-[a367e5] font-medium">({event.registrations} registrations)</p>
                    </div>
                  </article>
                ))}
              </div>
            ))}
          </div>
        )}
        
        {/* Registrations Section */}
        {section === 'registrations' && (
          <div className="py-12">
            <h2 className="text-2xl font-bold mb-6">Event Registrations</h2>
            {organizerRegistrations.length === 0 ? (
              <div className="text-center py-8">
                <AlertCircle className="w-12 h-12 text-[6b6375] mx-auto mb-4" />
                <p className="text-[6b6375]">No registrations found.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {organizerRegistrations.map((reg) => (
                  <div key={reg.id} className="bg-[1e1e1a] rounded-2xl p-5 flex items-center justify-between">
                    <div>
                      <h4 className="font-medium">{reg.event}</h4>
                      <p className="text-sm text-[6b6375]">Tickets: {reg.count}</p>
                    </div>
                    <span className="px-3 py-1 rounded text-xs font-medium bg-[1a1a1a] text-[a367e5]">
                      {reg.ticketType}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        
        {/* Profile Section */}
        {section === 'profile' && (
          <div className="py-12">
            <h2 className="text-2xl font-bold mb-6">Organizer Profile</h2>
            <div className="bg-[1e1e1a] rounded-2xl p-6">
              <div className="text-center mb-6">
                <div className="w-14 h-14 rounded-lg bg-[17171a] flex items-center justify-center mx-auto mb-4">
                  <svg width="24" height="24" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                  </svg>
                </div>
                <h3 className="text-xl font-bold">Organizer Name</h3>
                <p className="text-[6b6375]">Organizer since 2024</p>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm text-[6b6375] mb-1">Email</p>
                  <p className="font-medium">{user.email}</p>
                </div>
                <div>
                  <p className="text-sm text-[6b6375] mb-1">Role</p>
                  <p className="font-medium">Organizer</p>
                </div>
              </div>
            </div>
          </div>
        )}
      </Container>
    </section>
  );
};

export default OrganizerDashboard;