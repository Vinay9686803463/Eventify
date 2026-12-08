import { Routes, Route } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import HomePage from './pages/public/HomePage';
import EventsPage from './pages/public/EventsPage';
import EventDetailsPage from './pages/public/EventDetailsPage';
import LoginPage from './pages/auth/LoginPage';
import RegisterPage from './pages/auth/RegisterPage';
import AttendeeDashboard from './pages/attendee/DashboardPage';
import OrganizerDashboard from './pages/organizer/OrganizerDashboardPage';
import AdminDashboard from './pages/admin/AdminDashboardPage';
import ProfilePage from './pages/attendee/ProfilePage';

function Routes() {
  // Check authentication and role
  const { user, isLoading } = useAuth();

  // While loading, show nothing
  if (isLoading) {
    return null;
  }

  // If already authenticated, redirect based on role
  if (user) {
    if (user.role === 'admin') {
      return <Route path="/admin" element={<AdminDashboard />} />;
    }
    if (user.role === 'organizer') {
      return <Route path="/organizer" element={<OrganizerDashboard />} />;
    }
    // attendee or default role
    return (
      <>
        <Route path="/" element={<HomePage />} />
        <Route path="/explore" element={<EventsPage />} />
        <Route path="/event/:slug" element={<EventDetailsPage />} />
        <Route path="/attendee" element={<AttendeeDashboard />} />
        <Route path="/profile" element={<ProfilePage />} />
      </>
    );
  }

  // Public pages for unauthenticated users
  return (
    <>
      <Route path="/" element={<HomePage />} />
      <Route path="/explore" element={<EventsPage />} />
      <Route path="/event/:slug" element={<EventDetailsPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
    </>
  );
}

export default Routes;
