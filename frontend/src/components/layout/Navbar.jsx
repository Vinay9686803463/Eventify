import { useState, useRef, useEffect } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Menu, X, CalendarDays, ChevronDown, User, LogOut, LayoutDashboard, Plus, Ticket, TicketCheck } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { getDashboardPath } from '../../utils/navigation'
import AuthLink from '../AuthLink'
import useAccountMenu from './useAccountMenu'

const navItems = [
  { to: '/home', label: 'Home' },
  { to: '/explore', label: 'Explore Events' },
  { to: '/explore?view=categories', label: 'Categories' },
  { to: '/home#about', label: 'About' },
]

export default function Navbar() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [mobileOpen, setMobileOpen] = useState(false)
  const account = useAccountMenu()
  const toggle = useRef(null)
  const { pathname, search, hash } = useLocation()
  const current = pathname === '/explore' && new URLSearchParams(search).get('view') === 'categories'
    ? '/explore?view=categories' : pathname === '/home' && hash === '#about' ? '/home#about' : pathname

  useEffect(() => {
    if (!mobileOpen) return
    const onResize = () => { if (window.innerWidth > 1024) setMobileOpen(false) }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [mobileOpen])

  const closeMobile = () => setMobileOpen(false)

  const handleLogout = () => {
    logout()
    account.close()
    closeMobile()
    navigate('/login', { replace: true })
  }

  const dashboardPath = getDashboardPath(user?.role)
  const canCreate = user?.role === 'organizer' || user?.role === 'admin'
  const initials = (user?.full_name || user?.email || 'U').trim().charAt(0).toUpperCase()

  return (
    <header className="navbar" onKeyDown={e => {
      if (e.key === 'Escape' && mobileOpen) {
        closeMobile()
        toggle.current.focus()
      }
    }} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) closeMobile() }}>
      <div className="container navbar-inner">
        <Link to="/home" className="brand" onClick={closeMobile} aria-label="Eventify home">
          <div className="brand-mark">
            <CalendarDays size={20} />
          </div>
          <div className="brand-name">Event<span>ify</span></div>
        </Link>

        <nav className="nav-links" aria-label="Primary navigation">
          {navItems.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              aria-current={current === item.to ? 'page' : undefined}
              className={`nav-link${current === item.to ? ' active' : ''}`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="nav-actions">
          {user ? (
            <div className="user-menu" {...account.containerProps}>
              <button
                type="button"
                className="user-trigger"
                {...account.triggerProps}
              >
                <span className="avatar">{initials}</span>
                <span className="user-name">{user.full_name || user.email}</span>
                <ChevronDown size={16} color="var(--text-muted)" />
              </button>
              {account.open && (
                <div className="dropdown" role="menu" aria-label="Account" onClick={account.close}>
                  <Link to={dashboardPath} className="dropdown-item" role="menuitem">
                    <LayoutDashboard size={16} /> Dashboard
                  </Link>
                  <Link to="/attendee?section=bookings" className="dropdown-item" role="menuitem">
                    <Ticket size={16} /> My Bookings
                  </Link>
                  <Link to="/attendee?section=tickets" className="dropdown-item" role="menuitem">
                    <TicketCheck size={16} /> My Tickets
                  </Link>
                  <Link to="/attendee/profile" className="dropdown-item" role="menuitem">
                    <User size={16} /> Profile
                  </Link>
                  {canCreate && (
                    <Link to="/organizer?section=create" className="dropdown-item" role="menuitem">
                      <Plus size={16} /> Create event
                    </Link>
                  )}
                  <div className="dropdown-divider" />
                  <button type="button" className="dropdown-item" role="menuitem" onClick={handleLogout}>
                    <LogOut size={16} /> Sign out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              <AuthLink to="/login" className="nav-auth-link">Sign In</AuthLink>
              <AuthLink to="/register" className="btn btn-primary btn-sm">Register</AuthLink>
            </>
          )}
          <button
            type="button"
            ref={toggle}
            className="mobile-toggle"
            aria-controls="mobile-menu"
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((v) => !v)}
          >
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      <nav id="mobile-menu" aria-label="Primary navigation" className={`mobile-menu ${mobileOpen ? 'open' : ''}`}>
        <div className="container">
          {navItems.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              aria-current={current === item.to ? 'page' : undefined}
              className={`nav-link${current === item.to ? ' active' : ''}`}
              onClick={closeMobile}
            >
              {item.label}
            </Link>
          ))}
          <div className="mobile-menu-actions">
            {user ? (
              <>
                <Link to={dashboardPath} className="btn btn-outline btn-block" onClick={closeMobile}>Dashboard</Link>
                {canCreate && <Link to="/organizer?section=create" className="btn btn-primary btn-block" onClick={closeMobile}>Create Event</Link>}
                <button type="button" className="btn btn-ghost btn-block" onClick={handleLogout}>Sign out</button>
              </>
            ) : (
              <>
                <AuthLink to="/login" className="btn btn-outline btn-block" onClick={closeMobile}>Sign In</AuthLink>
                <AuthLink to="/register" className="btn btn-primary btn-block" onClick={closeMobile}>Register</AuthLink>
                <Link to="/organizer?section=create" className="btn btn-ghost btn-block" onClick={closeMobile}>Create Event</Link>
              </>
            )}
          </div>
        </div>
      </nav>
    </header>
  )
}
