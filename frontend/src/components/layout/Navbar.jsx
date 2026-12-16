import { useState, useRef, useEffect } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Menu, X, CalendarDays, ChevronDown, User, LogOut, LayoutDashboard, Plus, Ticket, TicketCheck } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import useAccountMenu from './useAccountMenu'

const navItems = [
  { to: '/', label: 'Home', end: true },
  { to: '/explore', label: 'Explore Events' },
  { to: '/explore?view=categories', label: 'Categories' },
  { to: '/#about', label: 'About', hash: true },
]

function getDashboardPath(role) {
  if (role === 'admin') return '/admin'
  if (role === 'organizer') return '/organizer'
  return '/attendee'
}

export default function Navbar() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [mobileOpen, setMobileOpen] = useState(false)
  const account = useAccountMenu()
  const toggle = useRef(null)
  const { pathname, search } = useLocation()
  const current = pathname === '/explore' && new URLSearchParams(search).get('view') === 'categories'
    ? '/explore?view=categories' : pathname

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
    navigate('/')
  }

  const handleAboutClick = (e) => {
    e.preventDefault()
    closeMobile()
    if (window.location.pathname !== '/') {
      navigate('/')
      setTimeout(() => document.getElementById('about')?.scrollIntoView({ behavior: 'smooth' }), 100)
    } else {
      document.getElementById('about')?.scrollIntoView({ behavior: 'smooth' })
    }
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
        <Link to="/" className="brand" onClick={closeMobile} aria-label="Eventify home">
          <div className="brand-mark">
            <CalendarDays size={20} />
          </div>
          <div className="brand-name">Event<span>ify</span></div>
        </Link>

        <nav className="nav-links" aria-label="Primary navigation">
          {navItems.map((item) => item.hash ? (
            <a key={item.label} href="/#about" className="nav-link" onClick={handleAboutClick}>{item.label}</a>
          ) : (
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
              <Link to="/login" className="nav-auth-link">Sign In</Link>
              <Link to="/register" className="btn btn-primary btn-sm">Register</Link>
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
          {navItems.map((item) => item.hash ? (
            <a key={item.label} href="/#about" className="nav-link" onClick={handleAboutClick}>{item.label}</a>
          ) : (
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
                <Link to="/login" className="btn btn-outline btn-block" onClick={closeMobile}>Sign In</Link>
                <Link to="/register" className="btn btn-primary btn-block" onClick={closeMobile}>Register</Link>
                <Link to={user ? dashboardPath : '/login'} className="btn btn-ghost btn-block" onClick={closeMobile}>Create Event</Link>
              </>
            )}
          </div>
        </div>
      </nav>
    </header>
  )
}
