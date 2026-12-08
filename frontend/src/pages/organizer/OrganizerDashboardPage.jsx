import { useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { Container } from '../../styles';
import { 
  Home, 
  Calendar, 
  Folder, 
  Ticket,
  Users,
  Settings,
  Logout,
  Loader2,
  AlertCircle,
  TrendingUp,
  DollarSign,
  Clipboard,
  BarChart2
} from 'lucide-react';

const OrganizerDashboard = () => {
  const { user, isLoading } = useAuth();
  const navigate = useNavigate();
  
  if (!user) {
    navigate('/login');
    return null;
  }
  
  // Dashboard state
  const [section, setSection] = useState('overview');
  const [events, setEvents] = useState([]);
  const [registrations, setRegistrations] = useState([]);
  
  useEffect(() => {
    // In production, fetch data from APIs
    const fetchData = async () => {
      // Mock data
      setEvents([
        { id: 1, title: 'Tech Conference', date: 'Mar 15', status: 'Published', registrations: 120 },
        { id: 2, title: 'Music Festival', date: 'Apr 20', status: 'Draft', registrations: 0 },
        { id: 3, title: 'Art Expo', date: 'May 10', status: 'Published', registrations: 89 },
      ]);
      
      setRegistrations([
        { id: 1, event: 'Tech Conference', ticketType: 'General', count: 50 },
        { id: 2, event: 'Music Festival', ticketType: 'VIP', count: 20 },
      ]);
    };
    
    fetchData();
  }, [user.id]);
  
  const navItems = [
    { key: 'overview', label: 'Overview', icon: Home },
    { key: 'events', label: 'My Events', icon: Calendar },
    { key: 'registrations', label: 'Registrations', icon: Folder },
    { key: 'tickets', label: 'Tickets', icon: Ticket },
    { key: 'profile', label: 'Profile', icon: User },
  ];
  
  const overviewStats = [
    { label: 'Total Events', value: '3', icon: Calendar, trending: '+12%' },
    { label: 'Tickets Issued', value: '140', icon: Ticket, trending: '+8%' },
    { label: 'Total Revenue', value: '$28,500', icon: DollarSign, trending: '+15%' },
    { label: 'Attendance Rate', value: '78%', icon: Users, trending: '+5%' },
  ];
  
  return (
    <section className="min-h-screen bg-background">
      <Container max-w-7xl>
        <header className="flex items-center justify-between mb-8">
          <h1 className="text-3xl font-bold">Dashboard</h1>
          
          <BtnGhost onClick={logout} className="flex items-center gap-2">
            <Logout className="w-4 h-4" />Logout
          </BtnGhost>
        </header>
        
        {/* Navigation */}
        <div className="flex gap-2 rounded-md bg-[var(--bg-card)] p-1">
          {navItems.map((item) => (
            <button
              key={item.key}
              onClick={() => setSection(item.key)}
              className={`flex-1 py-2 px-2 rounded-md text-sm font-medium transition-colors ${
                section === item.key 
                  ? 'bg-[var(--ac-soft)] text-[var(--ac)]' 
                  : 'text-[var(--fc-muted)] hover:bg-[var(--bg-card)] hover:text-[var(--ac)]'}
              }>
                <item.icon className="w-4 h-4 mr-2" />
                {item.label}
              </button>
            </button>
          ))}
        </div>
        
        {/* Overview Section */}
        {section === 'overview' && (
          <div className="py-12">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
              {overviewStats.map((stat, i) => (
                <div
                  key={i}
                  className="rounded-2xl bg-[var(--bg-card)] p-6 flex items-center gap-3 ${
                    i % 2 === 0 ? 'border-t border-b border-[var(--border)]' : 'border-l border-r border-[var(--border)]'
                  }"
                >
                  <stat.icon className="w-6 h-6 text-[var(--ac)]" />
                  <div>
                    <div className="text-lg font-bold">{stat.value}</div>
                    <div className="text-[var(--fc-muted)] text-sm">{stat.label}</div>
                  </div>
                </div>
              ))}
            </div>
            
            <div className="grid grid-cols-2 gap-4 mt-6">
              {/* Events chart placeholder */}
              <div className="rounded-2xl bg-[var(--bg-card)] h-64 flex items-center justify-center">
                <BarChart2 className="w-24 h-24 text-[var(--ac)]" />
                <p className="text-[var(--fc-muted)] mt-2">Events by Status</p>
              </div>
              
              {/* Revenue chart placeholder */}
              <div className="rounded-2xl bg-[var(--bg-card)] h-64 flex items-center justify-center">
                <DollarSign className="w-24 h-24 text-[var(--ac)]" />
                <p className="text-[var(--fc-muted)] mt-2">Daily Revenue</p>
              </div>
            </div>
          </div>
        )}
        
        {/* My Events Section */}
        {section === 'events' && (
          <div className="py-12">
            <h2 className="text-2xl font-bold mb-6">My Events</h2>
            
            {isLoading ? (
              <div className="text-center py-8">
                <Loader2 className="w-12 h-12 mx-auto mb-4 animate-spin" />
                <p className="text-[var(--fc-muted)]">Loading events...</p>
              </div>
            ) : events.length === 0 ? (
              <div className="text-center py-8">
                <AlertCircle className="w-12 h-12 text-[var(--fc-muted)] mx-auto mb-4" />
                <p className="text-[var(--fc-muted)]">No events found.</p>
                <BtnPrimary onClick={() => navigate('/organizer/create')}>
                  Create First Event
                </BtnPrimary>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {events.map((event) => (
                  <article
                    key={event.id}
                    className="bg-[var(--bg-card)] rounded-2xl overflow-hidden hover-shadow-lg transition-all duration-300"
                  >
                    <div className="relative h-48">
                      <img
                        src="/assets/hero.png"
                        alt={event.title}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-[var(--bg)] via-transparent to-transparent p-3">
                        <span className="text-xs font-medium bg-[var(--ac-soft)] text-[var(--ac)] rounded">{event.status}</span>
                      </div>
                    </div>
                    <div className="p-5">
                      <h3 className="font-bold mb-1">{event.title}</h3>
                      <p className="text-sm text-[var(--fc-muted)]">{event.date}</p>
                      <p className="text-[var(--ac)] font-medium">({event.registrations} registrations)</p>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}
        
        {/* Registrations Section */}
        {section === 'registrations' && (
          <div className="py-12">
            <h2 className="text-2xl font-bold mb-6">Event Registrations</h2>
            
            {registrations.length === 0 ? (
              <div className="text-center py-8">
                <AlertCircle className="w-12 h-12 text-[var(--fc-muted)] mx-auto mb-4" />
                <p className="text-[var(--fc-muted)]">No registrations found.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {registrations.map((reg) => (
                  <div
                    key={reg.id}
                    className="bg-[var(--bg-card)] rounded-2xl p-5 flex items-center justify-between"
                  >
                    <div>
                      <h4 className="font-medium">{reg.event}</h4>
                      <p className="text-sm text-[var(--fc-muted)]">Tickets: {reg.count}</p>
                    </div>
                    <span className={`px-3 py-1 rounded text-xs font-medium bg-[var(--ac-soft)] text-[var(--ac)]`}>
                      {reg.ticketType}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        
        {/* Tickets Section */}
        {section === 'tickets' && (
          <div className="py-12">
            <h2 className="text-2xl font-bold mb-6">Tickets Overview</h2>
            <p className="text-[var(--fc-muted)] mb-6">
              Manage and track ticket sales for your events.
            </p>
            {/* Ticket management UI would go here */}
          </div>
        )}
        
        {/* Profile Section */}
        {section === 'profile' && (
          <div className="py-12">
            <h2 className="text-2xl font-bold mb-6">Organizer Profile</h2>
            <div className="bg-[var(--bg-card)] rounded-2xl p-6">
              <div className="text-center mb-6">
                <div className="w-16 h-16 rounded-lg bg-[var(--ac-soft)] flex items-center justify-center mx-auto mb-4">
                  <User className="w-8 h-8 text-[var(--ac)]" />
                </div>
                <h3 className="text-xl font-bold">Organizer Name</h3>
                <p className="text-[var(--fc-muted)]">Organizer since 2024</p>
              </div>
              
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm text-[var(--fc-muted)] mb-1">Email</p>
                  <p className="font-medium">{user.email}</p>
                </div>
                <div>
                  <p className="text-sm text-[var(--fc-muted)] mb-1">Role</p>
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
