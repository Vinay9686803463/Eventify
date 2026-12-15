import { lazy, Suspense } from 'react'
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
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage'
import ResetPasswordPage from './pages/auth/ResetPasswordPage'
import VerifyEmailPage from './pages/auth/VerifyEmailPage'
import NotFoundPage from './pages/public/NotFoundPage'

// Route-level code splitting: dashboards (incl. Recharts) load on demand.
const AttendeeDashboard = lazy(() => import('./pages/attendee/DashboardPage'))
const ProfilePage = lazy(() => import('./pages/attendee/ProfilePage'))
const OrganizerDashboard = lazy(() => import('./pages/organizer/OrganizerDashboardPage'))
const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboardPage'))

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

function Lazy({ children }) {
  return <Suspense fallback={<PageLoader />}>{children}</Suspense>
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
        <Route path="/forgot-password" element={<PublicOnlyRoute><SiteLayout><ForgotPasswordPage /></SiteLayout></PublicOnlyRoute>} />
        <Route path="/reset-password" element={<PublicOnlyRoute><SiteLayout><ResetPasswordPage /></SiteLayout></PublicOnlyRoute>} />
        <Route path="/verify-email" element={<SiteLayout><VerifyEmailPage /></SiteLayout>} />

        <Route path="/attendee" element={<ProtectedRoute roles={['attendee', 'organizer', 'admin']}><Lazy><AttendeeDashboard /></Lazy></ProtectedRoute>} />
        <Route path="/attendee/profile" element={<ProtectedRoute roles={['attendee', 'organizer', 'admin']}><Lazy><ProfilePage /></Lazy></ProtectedRoute>} />
        <Route path="/organizer" element={<ProtectedRoute roles={['organizer', 'admin']}><Lazy><OrganizerDashboard /></Lazy></ProtectedRoute>} />
        <Route path="/admin" element={<ProtectedRoute roles={['admin']}><Lazy><AdminDashboard /></Lazy></ProtectedRoute>} />

        <Route path="*" element={<SiteLayout><NotFoundPage /></SiteLayout>} />
      </Routes>
    </ErrorBoundary>
  )
}
