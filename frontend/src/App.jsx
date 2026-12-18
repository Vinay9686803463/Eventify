import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import { getDashboardPath } from './utils/navigation'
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
import UnauthorizedPage from './pages/public/UnauthorizedPage'

// Route-level code splitting: dashboards (incl. Recharts) load on demand.
const AttendeeDashboard = lazy(() => import('./pages/attendee/DashboardPage'))
const ProfilePage = lazy(() => import('./pages/attendee/ProfilePage'))
const OrganizerDashboard = lazy(() => import('./pages/organizer/OrganizerDashboardPage'))
const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboardPage'))

function PageLoader() {
  return (
    <div role="status" style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>
      Loading...
    </div>
  )
}

function ProtectedRoute({ children, roles }) {
  const { user, isLoading } = useAuth()
  const location = useLocation()
  if (isLoading) return <PageLoader />
  if (!user) return <Navigate to="/login" state={{ from: location }} replace />
  if (roles && !roles.includes(user.role)) return <Navigate to="/unauthorized" replace />
  return children
}

// Only resume known app destinations. Auth pages and the root are redirects themselves.
function canResume(from, role) {
  const path = from?.pathname
  if (typeof path !== 'string') return false
  if (path === '/admin') return role === 'admin'
  if (path === '/organizer') return role === 'organizer' || role === 'admin'
  if (path === '/checkout') return Boolean(from.state?.eventId)
  return /^\/(?:attendee(?:\/profile)?|event\/[\w-]+|booking-confirmation\/\d+)$/.test(path)
}

function PublicOnlyRoute({ children }) {
  const { user, isLoading } = useAuth()
  const { pathname, state } = useLocation()
  if (isLoading) return <PageLoader />
  if (!user) return children
  const from = state?.from
  if ((pathname === '/login' || pathname === '/register') && canResume(from, user.role)) {
    return <Navigate to={from} state={from.state} replace />
  }
  return <Navigate to={getDashboardPath(user.role)} replace />
}

function Lazy({ children }) {
  return <Suspense fallback={<PageLoader />}>{children}</Suspense>
}

function SessionExpiredBanner() {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const onExpired = () => setVisible(true)
    window.addEventListener('eventify:session-expired', onExpired)
    return () => window.removeEventListener('eventify:session-expired', onExpired)
  }, [])
  if (!visible) return null
  return (
    <div role="alert" style={{ background: '#FFFBEB', borderBottom: '1px solid #FDE68A', color: '#92400E' }}>
      <div className="container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, paddingTop: 10, paddingBottom: 10, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 14 }}>Your session has expired. Please sign in again to continue.</span>
        <span style={{ display: 'inline-flex', gap: 10, alignItems: 'center' }}>
          <Link to="/login" onClick={() => setVisible(false)} style={{ fontWeight: 700, color: '#92400E', textDecoration: 'underline' }}>Sign in</Link>
          <button type="button" onClick={() => setVisible(false)} aria-label="Dismiss session expired message" style={{ fontSize: 16, lineHeight: 1, padding: 4 }}>×</button>
        </span>
      </div>
    </div>
  )
}

function SiteLayout({ children }) {
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">Skip to content</a>
      <Navbar />
      <SessionExpiredBanner />
      <main className="main-content" id="main" tabIndex={-1}>{children}</main>
      <Footer />
    </div>
  )
}

export default function App() {
  const location = useLocation()
  const previous = useRef(location)
  useEffect(() => {
    const { pathname, hash } = location
    const last = previous.current
    previous.current = location
    if (pathname === '/home' && hash === '#about') {
      document.getElementById('about')?.scrollIntoView({ behavior: 'smooth' })
    } else if (last.pathname !== '/' && (last.pathname !== pathname || last.hash === '#about')) {
      document.getElementById('main')?.focus({ preventScroll: true })
      window.scrollTo({ top: 0, behavior: 'instant' })
    }
  }, [location])

  return (
    <ErrorBoundary>
      <Routes>
        <Route path="/" element={<PublicOnlyRoute><Navigate to="/login" replace /></PublicOnlyRoute>} />
        <Route path="/home" element={<SiteLayout><HomePage /></SiteLayout>} />
        <Route path="/explore" element={<SiteLayout><ExplorePage /></SiteLayout>} />
        <Route path="/event/:id" element={<SiteLayout><EventDetailsPage /></SiteLayout>} />
        <Route path="/checkout" element={<ProtectedRoute><SiteLayout><CheckoutPage /></SiteLayout></ProtectedRoute>} />
        <Route path="/booking-confirmation/:registrationId" element={<ProtectedRoute><SiteLayout><BookingConfirmationPage /></SiteLayout></ProtectedRoute>} />

        <Route path="/login" element={<PublicOnlyRoute><SiteLayout><LoginPage /></SiteLayout></PublicOnlyRoute>} />
        <Route path="/register" element={<PublicOnlyRoute><SiteLayout><RegisterPage /></SiteLayout></PublicOnlyRoute>} />
        <Route path="/forgot-password" element={<PublicOnlyRoute><SiteLayout><ForgotPasswordPage /></SiteLayout></PublicOnlyRoute>} />
        <Route path="/reset-password" element={<SiteLayout><ResetPasswordPage /></SiteLayout>} />
        <Route path="/verify-email" element={<SiteLayout><VerifyEmailPage /></SiteLayout>} />

        <Route path="/attendee" element={<ProtectedRoute roles={['attendee', 'organizer', 'admin']}><Lazy><AttendeeDashboard /></Lazy></ProtectedRoute>} />
        <Route path="/attendee/profile" element={<ProtectedRoute roles={['attendee', 'organizer', 'admin']}><Lazy><ProfilePage /></Lazy></ProtectedRoute>} />
        <Route path="/organizer" element={<ProtectedRoute roles={['organizer', 'admin']}><Lazy><OrganizerDashboard /></Lazy></ProtectedRoute>} />
        <Route path="/admin" element={<ProtectedRoute roles={['admin']}><Lazy><AdminDashboard /></Lazy></ProtectedRoute>} />

        <Route path="/unauthorized" element={<SiteLayout><UnauthorizedPage /></SiteLayout>} />
        <Route path="*" element={<SiteLayout><NotFoundPage /></SiteLayout>} />
      </Routes>
    </ErrorBoundary>
  )
}
