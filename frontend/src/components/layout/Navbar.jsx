import { useState, useRef, useEffect } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { Menu, X, CalendarDays, ChevronDown, User, LogOut, LayoutDashboard, Plus, Ticket, TicketCheck } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'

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
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const menuRef = useRef(null)

  useEffect(() => {
    function onDocClick(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) setUserMenuOpen(false)
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [])

  useEffect(() => {
    if (!mobileOpen) return
    const onResize = () => { if (window.innerWidth > 980) setMobileOpen(false) }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [mobileOpen])

  const closeMobile = () => setMobileOpen(false)

  const handleLogout = () => {
    logout()
    setUserMenuOpen(false)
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
    <header className="navbar">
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
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => `nav-link${isActive && !item.to.includes('?') ? ' active' : ''}`}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="nav-actions">
          {user ? (
            <div className="user-menu" ref={menuRef}>
              <button
                type="button"
                className="user-trigger"
                onClick={() => setUserMenuOpen((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={userMenuOpen}
              >
                <span className="avatar">{initials}</span>
                <span className="user-name">{user.full_name || user.email}</span>
                <ChevronDown size={16} color="#64748B" />
              </button>
              {userMenuOpen && (
                <div className="dropdown" role="menu">
                  <Link to={dashboardPath} className="dropdown-item" role="menuitem" onClick={() => setUserMenuOpen(false)}>
                    <LayoutDashboard size={16} /> Dashboard
                  </Link>
                  <Link to="/attendee" className="dropdown-item" role="menuitem" onClick={() => setUserMenuOpen(false)}>
                    <Ticket size={16} /> My Bookings
                  </Link>
                  <Link to="/attendee" className="dropdown-item" role="menuitem" onClick={() => setUserMenuOpen(false)}>
                    <TicketCheck size={16} /> My Tickets
                  </Link>
                  <Link to="/attendee/profile" className="dropdown-item" role="menuitem" onClick={() => setUserMenuOpen(false)}>
                    <User size={16} /> Profile
                  </Link>
                  {canCreate && (
                    <Link to={dashboardPath} className="dropdown-item" role="menuitem" onClick={() => setUserMenuOpen(false)}>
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
            className="mobile-toggle"
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((v) => !v)}
          >
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      <div className={`mobile-menu ${mobileOpen ? 'open' : ''}`}>
        <div className="container">
          {navItems.map((item) => item.hash ? (
            <a key={item.label} href="/#about" className="nav-link" onClick={handleAboutClick}>{item.label}</a>
          ) : (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => `nav-link${isActive && !item.to.includes('?') ? ' active' : ''}`}
              onClick={closeMobile}
            >
              {item.label}
            </NavLink>
          ))}
          <div className="mobile-menu-actions">
            {user ? (
              <>
                <Link to={dashboardPath} className="btn btn-outline btn-block" onClick={closeMobile}>Dashboard</Link>
                {canCreate && <Link to={dashboardPath} className="btn btn-primary btn-block" onClick={closeMobile}>Create Event</Link>}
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
      </div>
    </header>
  )
}
