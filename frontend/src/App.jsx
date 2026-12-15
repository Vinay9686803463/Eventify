import { Routes, Route, Navigate } from 'react-router-dom';
import HomePage from './pages/public/HomePage';
import EventsPage from './pages/public/EventsPage';
import EventDetailsPage from './pages/public/EventDetailsPage';
import LoginPage from './pages/auth/LoginPage';
import RegisterPage from './pages/auth/RegisterPage';
import AttendeeDashboard from './pages/attendee/DashboardPage';
import OrganizerDashboard from './pages/organizer/OrganizerDashboardPage';
import AdminDashboard from './pages/admin/AdminDashboardPage';
import ProfilePage from './pages/attendee/ProfilePage';
import { useAuth } from './context/AuthContext';

function App() {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return <div className="min-h-screen flex items-center justify-center">Loading...</div>;
  }

  // Authenticated users get role-based dashboard routes plus public pages.
  if (user) {
    return (
      <div className="min-h-screen bg-background">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/explore" element={<EventsPage />} />
          <Route path="/event/:slug" element={<EventDetailsPage />} />
          <Route path="/attendee" element={<AttendeeDashboard />} />
          <Route path="/attendee/profile" element={<ProfilePage />} />
          <Route path="/organizer" element={<OrganizerDashboard />} />
          <Route path="/admin" element={<AdminDashboard />} />
          <Route path="/login" element={<Navigate to={user.role === 'admin' ? '/admin' : user.role === 'organizer' ? '/organizer' : '/attendee'} replace />} />
          <Route path="/register" element={<Navigate to={user.role === 'admin' ? '/admin' : user.role === 'organizer' ? '/organizer' : '/attendee'} replace />} />
          <Route path="*" element={<Navigate to={user.role === 'admin' ? '/admin' : user.role === 'organizer' ? '/organizer' : '/attendee'} replace />} />
        </Routes>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/explore" element={<EventsPage />} />
        <Route path="/event/:slug" element={<EventDetailsPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  );
}

export default App;
