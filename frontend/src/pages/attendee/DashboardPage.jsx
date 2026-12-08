import { useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { Container } from '../../styles';
import { 
  Home, 
  Calendar, 
  Folder, 
  Ticket, 
  User,
  Logout,
  Loader2,
  AlertCircle 
} from 'lucide-react';

const AttendeeDashboard = () => {
  const { user, isLoading } = useAuth();
  const navigate = useNavigate();
  
  if (!user) {
    navigate('/login');
    return null;
  }
  
  // State for dashboard sections
  const [section, setSection] = useState('overview');
  const [registrations, setRegistrations] = useState([]);
  const [myTickets, setMyTickets] = useState([]);
  
  useEffect(() => {
    // In production, fetch data from APIs
    // - My registrations
    // - My tickets
    // Set loading states
    const fetchData = async () => {
      // Mock data fetch
      setRegistrations([
        { id: 1, event: 'Tech Conference', date: 'Mar 15', status: 'Confirmed' },
        { id: 2, event: 'Music Festival', date: 'Apr 20', status: 'Pending' },
      ]);
      
      setMyTickets([
        { id: 1, event: 'Tech Conference', ticketNumber: 'TKT-12345', status: 'Issued' },
        { id: 2, event: 'Music Festival', ticketNumber: 'TKT-67890', status: 'Used' },
      ]);
    };
    
    fetchData();
  }, [user.id]);
  
  const navItems = [
    { key: 'overview', label: 'Overview', icon: Home },
    { key: 'registrations', label: 'My Registrations', icon: Folder },
    { key: 'tickets', label: 'My Tickets', icon: Ticket },
    { key: 'profile', label: 'Profile', icon: User },
  ];
  
  return (
    <section className="min-h-screen bg-background">
      <Container>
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
        
        {/* Content based on selected section */}
        {section === 'overview' && (
          <div className="py-12">
            <div className="grid md:grid-cols-3 gap-4 mb-6">
              <div className="bg-[var(--bg-card)] rounded-2xl p-6 text-center">
                <Calendar className="w-8 h-8 text-[var(--ac)] mx-auto mb-3" />
                <div>
                  <div className="text-3xl font-bold" id="total-events">4</div>
                  <div className="text-[var(--fc-muted)]">Total Events</div>
                </div>
              </div>
              <div className="bg-[var(--bg-card)] rounded-2xl p-6 text-center">
                <Ticket className="w-8 h-8 text-[var(--ac)] mx-auto mb-3" />
                <div>
                  <div className="text-3xl font-bold" id="total-tickets">3</div>
                  <div className="text-[var(--fc-muted)]">Tickets</div>
                </div>
              </div>
              <div className="bg-[var(--bg-card)] rounded-2xl p-6 text-center">
                <Heart className="w-8 h-8 text-[var(--ac)] mx-auto mb-3" />
                <div>
                  <div className="text-3xl font-bold" id="total-registered">2</div>
                  <div className="text-[var(--fc-muted)]">Registrations</div>
                </div>
              </div>
            </div>
            
            <p className="text-[var(--fc-muted)] mt-6">
              Welcome {user.full_name || 'there'}! Here's your event overview.
            </p>
          </div>
        )}
        
        {section === 'registrations' && (
          <div className="py-12">
            <h2 className="text-2xl font-bold mb-6">My Registrations</h2>
            {isLoading ? (
              <div className="text-center py-8">
                <Loader2 className="w-12 h-12 mx-auto mb-4 animate-spin" />
                <p className="text-[var(--fc-muted)]">Loading registrations...</p>
              </div>
            ) : registrations.length === 0 ? (
              <div className="text-center py-8">
                <AlertCircle className="w-12 h-12 text-[var(--fc-muted)] mx-auto mb-4" />
                <p className="text-[var(--fc-muted)]">No registrations yet.</p>
                <BtnPrimary onClick={() => navigate('/explore')}>
                  Browse Events
                </BtnPrimary>
              </div>
            ) : (
              <div className="space-y-4">
                {registrations.map((reg) => (
                  <div
                    key={reg.id}
                    className="bg-[var(--bg-card)] rounded-2xl p-5 flex items-center justify-between"
                  >
                    <div>
                      <h4 className="font-medium">{reg.event}</h4>
                      <p className="text-sm text-[var(--fc-muted)]">{reg.date}</p>
                    </div>
                    <span className={`px-3 py-1 rounded text-xs font-medium ${
                      reg.status === 'Confirmed' ? 'bg-[var(--ac-soft)] text-[var(--ac)]' :
                      reg.status === 'Pending' ? 'bg-[var(--bg)] text-[var(--ac)]' :
                      'bg-[var(--fc-subtle)] text-[var(--fc)]'
                    }`}>
                      {reg.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        
        {section === 'tickets' && (
          <div className="py-12">
            <h2 className="text-2xl font-bold mb-6">My Tickets</h2>
            {isLoading ? (
              <div className="text-center py-8">
                <Loader2 className="w-12 h-12 mx-auto mb-4 animate-spin" />
                <p className="text-[var(--fc-muted)]">Loading tickets...</p>
              </div>
            ) : myTickets.length === 0 ? (
              <div className="text-center py-8">
                <AlertCircle className="w-12 h-12 text-[var(--fc-muted)] mx-auto mb-4" />
                <p className="text-[var(--fc-muted)]">No tickets yet.</p>
                <BtnPrimary onClick={() => navigate('/explore')}>
                  Browse Events
                </BtnPrimary>
              </div>
            ) : (
              <div className="space-y-4">
                {myTickets.map((ticket) => (
                  <div
                    key={ticket.id}
                    className="bg-[var(--bg-card)] rounded-2xl p-5 flex items-center justify-between"
                  >
                    <div>
                      <h4 className="font-medium">{ticket.event}</h4>
                      <p className="text-sm text-[var(--fc-muted)]">{ticket.date}</p>
                    </div>
                    <span className={`px-3 py-1 rounded text-xs font-medium ${
                      ticket.status === 'Issued' ? 'bg-[var(--ac-soft)] text-[var(--ac)]' :
                      ticket.status === 'Used' ? 'bg-[var(--fc-subtle)] text-[var(--fc)]' :
                      'bg-[var(--ac)] text-[var(--bg)]'
                    }`}>
                      {ticket.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
            
            {/* QR Code Display */}
            <div className="mt-8 p-6 bg-[var(--bg-card)] rounded-2xl">
              <h3 className="text-xl font-bold mb-4">QR Ticket</h3>
              <p className="text-[var(--fc-muted)] mb-4">
                Scan the QR code at the event entrance for check-in.
              </p>
              <div className="flex justify-center">
                <div className="w-32 h-32 rounded-2xl bg-[var(--bg)] flex items-center justify-center">
                  <svg className="w-16 h-16 text-[var(--ac)]" viewBox="0 0 24 24">
                    <path fill="none" stroke="currentColor" stroke-width="1" d="M19 21l-7-5-7+5 2-8 2+8-7+5 7+5z" />
                  </svg>
                  <p className="text-center mt-1">Scan Me</p>
                </div>
              </div>
              <p className="text-center text-sm mt-3">
                If QR display is unavailable, present your ticket number: <strong>TKT-12345</strong>
              </p>
            </div>
          </div>
        )}
        
        {section === 'profile' && (
          <ProfilePage />
        )}
      </Container>
    </section>
  );
};

export default AttendeeDashboard;
