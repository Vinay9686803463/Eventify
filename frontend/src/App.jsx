import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import Navbar from './components/layout/Navbar'
import Footer from './components/layout/Footer'
import ErrorBoundary from './components/ErrorBoundary'
import HomePage from './pages/public/HomePage'
import ExplorePage from './pages/public/EventsPage'
import EventDetailsPage from './pages/public/EventDetailsPage'
import CheckoutPage from './pages/public/CheckoutPage'
import BookingConfirmationPage from './pages/public/BookingConfirmationPage'
import LoginPage from './pages/auth/LoginPage'
import RegisterPage from './pages/auth/RegisterPage'
import AttendeeDashboard from './pages/attendee/DashboardPage'
import ProfilePage from './pages/attendee/ProfilePage'
import OrganizerDashboard from './pages/organizer/OrganizerDashboardPage'
import AdminDashboard from './pages/admin/AdminDashboardPage'

function PageLoader() {
  return (
    <div style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>
      Loading...
    </div>
  )
}

function ProtectedRoute({ children, roles }) {
  const { user, isLoading } = useAuth()
  if (isLoading) return <PageLoader />
  if (!user) return <Navigate to="/login" replace />
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />
  return children
}

function PublicOnlyRoute({ children }) {
  const { user, isLoading } = useAuth()
  if (isLoading) return <PageLoader />
  if (user) {
    if (user.role === 'admin') return <Navigate to="/admin" replace />
    if (user.role === 'organizer') return <Navigate to="/organizer" replace />
    return <Navigate to="/attendee" replace />
  }
  return children
}

function SiteLayout({ children }) {
  return (
    <div className="app-shell">
      <Navbar />
      <main className="main-content">{children}</main>
      <Footer />
    </div>
  )
}

export default function App() {
  return (
    <ErrorBoundary>
      <Routes>
        <Route path="/" element={<SiteLayout><HomePage /></SiteLayout>} />
        <Route path="/explore" element={<SiteLayout><ExplorePage /></SiteLayout>} />
        <Route path="/event/:id" element={<SiteLayout><EventDetailsPage /></SiteLayout>} />
        <Route path="/checkout" element={<ProtectedRoute><SiteLayout><CheckoutPage /></SiteLayout></ProtectedRoute>} />
        <Route path="/booking-confirmation/:registrationId" element={<ProtectedRoute><SiteLayout><BookingConfirmationPage /></SiteLayout></ProtectedRoute>} />

        <Route path="/login" element={<PublicOnlyRoute><SiteLayout><LoginPage /></SiteLayout></PublicOnlyRoute>} />
        <Route path="/register" element={<PublicOnlyRoute><SiteLayout><RegisterPage /></SiteLayout></PublicOnlyRoute>} />

        <Route path="/attendee" element={<ProtectedRoute roles={['attendee', 'organizer', 'admin']}><AttendeeDashboard /></ProtectedRoute>} />
        <Route path="/attendee/profile" element={<ProtectedRoute roles={['attendee', 'organizer', 'admin']}><ProfilePage /></ProtectedRoute>} />
        <Route path="/organizer" element={<ProtectedRoute roles={['organizer', 'admin']}><OrganizerDashboard /></ProtectedRoute>} />
        <Route path="/admin" element={<ProtectedRoute roles={['admin']}><AdminDashboard /></ProtectedRoute>} />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </ErrorBoundary>
  )
}
