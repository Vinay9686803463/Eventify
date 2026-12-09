import { useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { Container } from '../../styles';
import { Home, Calendar, Folder, Ticket, User } from 'lucide-react';

const AttendeeDashboard = () => {
  const { user, isLoading } = useAuth();
  
  if (!user) {
    window.localStorage.removeItem('token');
    return null;
  }
  
  const [section, setSection] = useState('overview');
  
  // Mock data
  const attendeeRegistrations = [
    { id: 1, event: 'Tech Conference', date: 'Mar 15', status: 'Confirmed' },
    { id: 2, event: 'Music Festival', date: 'Apr 20', status: 'Pending' },
  ];
  
  const attendeeTickets = [
    { id: 1, event: 'Tech Conference', ticketNumber: 'TKT-12345', status: 'Issued' },
    { id: 2, event: 'Music Festival', ticketNumber: 'TKT-67890', status: 'Used' },
  ];
  
  return (
    <section className="min-h-screen bg-background">
      <Container max-w-md>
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
            key="registrations"
            onClick={() => setSection('registrations')}
            className={section === 'registrations' ? 'bg-[1a1a1a] text-[a367e5]' : 'text-[6b6375] hover:bg-[1e1e1e] hover:text-[a367e5]'}
          >
            <Folder className="w-4 h-4 mr-2" />My Registrations
          </button>
          <button
            key="tickets"
            onClick={() => setSection('tickets')}
            className={section === 'tickets' ? 'bg-[1a1a1a] text-[a367e5]' : 'text-[6b6375] hover:bg-[1e1e1e] hover:text-[a367e5]'}
          >
            <Ticket className="w-4 h-4 mr-2" />My Tickets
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
              <div className="bg-[1a1a1a] rounded-2xl p-5 text-center">
                <Home className="w-6 h-6 text-[a367e5] mx-auto mb-3" />
                <div>
                  <div className="text-2xl font-bold" id="total-events">4</div>
                  <div className="text-[6b6375 text-sm]">Total Events</div>
                </div>
              </div>
              <div className="bg-[1a1a1a] rounded-2xl p-5 text-center">
                <Ticket className="w-6 h-6 text-[a367e5] mx-auto mb-3" />
                <div>
                  <div className="text-2xl font-bold" id="total-tickets">3</div>
                  <div className="text-[6b6375 text-sm]">Tickets</div>
                </div>
              </div>
              <div className="bg-[1a1a1a] rounded-2xl p-5 text-center">
                <svg className="w-6 h-6 text-[a367e5] mx-auto mb-3" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 6v6l4 4m4-4v6l-4 4m-6-4l4-4m0 0L12 6m-4 4l4 4M6 12H2a2 2 0 01-2-2V6a2 2 0 012-2h4" />
                </svg>
                <div>
                  <div className="text-2xl font-bold" id="total-registered">2</div>
                  <div className="text-[6b6375 text-sm]">Registrations</div>
                </div>
              </div>
            </div>
            <p className="text-[6b6375] mt-6">Welcome <span className="font-medium">{user.full_name || 'there'}</span>! Here's your event overview.</p>
          </div>
        )}
        
        {/* Registrations Section */}
        {section === 'registrations' && (
          <div className="py-12">
            <h2 className="text-2xl font-bold mb-6">My Registrations</h2>
            <div className="space-y-4">
              {attendeeRegistrations.map((reg) => (
                <div key={reg.id} className="bg-[1e1e1e] rounded-xl p-4 flex items-center justify-between">
                  <div>
                    <h4 className="font-medium">{reg.event}</h4>
                    <p className="text-sm text-[6b6375]">{reg.date}</p>
                  </div>
                  <span className="px-3 py-1 rounded text-xs font-medium bg-[1a1a1a] text-[a367e5]">
                    {reg.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
        
        {/* Tickets Section */}
        {section === 'tickets' && (
          <div className="py-12">
            <h2 className="text-2xl font-bold mb-6">My Tickets</h2>
            <div className="space-y-4">
              {attendeeTickets.map((ticket) => (
                <div key={ticket.id} className="bg-[1e1e1e] rounded-xl p-4 flex items-center justify-between">
                  <div>
                    <h4 className="font-medium">{ticket.event}</h4>
                    <p className="text-sm text-[6b6375]">{ticket.date}</p>
                  </div>
                  <span className="px-3 py-1 rounded text-xs font-medium bg-[1a1a1a] text-[a367e5]">
                    {ticket.status}
                  </span>
                </div>
              ))}
            </div>
            <div className="mt-8 pt-6 border-t border-[2a2a2a]">
              <h3 className="text-xl font-bold mb-4">QR Ticket</h3>
              <p className="text-[6b6375] mb-4">
                Scan the QR code at the event entrance for check-in.
              </p>
              <div className="flex justify-center">
                <div className="w-28 h-28 rounded-2xl bg-[1e1e1a] flex items-center justify-center">
                  <svg className="w-14 h-14 text-[a367e5]" viewBox="0 0 24 24">
                    <path fill="none" stroke="currentColor" strokeWidth="1" d="M19 21l-7-5-7+5 2-8 2+8-7+5 7+5z" />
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
        
        {/* Profile Section */}
        {section === 'profile' && (
          <div className="py-12">
            <h2 className="text-2xl font-bold mb-6">Profile</h2>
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

export default AttendeeDashboard;