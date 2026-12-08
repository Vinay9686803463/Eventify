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

// Protected route wrapper
const requireAuth = (Component) => (props) => {
  const { user, isLoading } = useAuth();
  
  if (isLoading) {
    return null;
  }
  
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  
  return <Component {...props} />;
};

const requireRole = (role) => (Component) => (props) => {
  const { user } = useAuth();
  
  if (!user || user.role !== role) {
    return <Navigate to="/explore" replace />;
  }
  
  return <Component {...props} />;
};

const PublicPage = () => {
  const { user, isLoading } = useAuth();
  
  if (isLoading) {
    return null;
  }
  
  // If already authenticated, redirect based on role
  if (user) {
    if (user.role === 'admin') {
      return <Navigate to="/admin" replace />;
    }
    if (user.role === 'organizer') {
      return <Navigate to="/organizer" replace />;
    }
    // attendee or default
    return <Navigate to="/attendee" replace />;
  }
  
  return null;
};

const RoleBasedRoute = ({ path, component, allowedRoles }) => ({
  ...allowedRoles ? { 
    path, 
    element: allowedRoles.includes(user.role) ? component : <Navigate to="/explore" replace /> 
  } : { path, element: component },
});

export default function Routes() {
  return (
    <Routes>
      {/* Public pages */}
      <Route path="/" element={<HomePage />} />
      <Route path="/explore" element={<EventsPage />} />
      <Route path="/event/:slug" element={<EventDetailsPage />} />
      
      {/* Authentication pages */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      
      {/* Auth check - redirects based on auth status */}
      <Route path="/attendee" element={<requireAuth(AttendeeDashboard) />} />
      <Route path="/organizer" element={<requireAuth(OrganizerDashboard) />} />
      <Route path="/admin" element={<requireAuth(AdminDashboard) />} />
      <Route path="/profile" element={<requireAuth(ProfilePage) />} />
    </Routes>
  );
};
