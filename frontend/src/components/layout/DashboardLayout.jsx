import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  Bell,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  User,
  X,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { getDashboardPath } from '../../utils/navigation'
import useAccountMenu from './useAccountMenu'

function getRoleLabel(role) {
  if (role === 'admin') return 'Admin'
  if (role === 'organizer') return 'Organizer'
  return 'Attendee'
}

export default function DashboardLayout({
  title,
  subtitle,
  navItems,
  children,
  actions = null,
}) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const account = useAccountMenu()
  const menuTrigger = useRef(null)
  const closeButton = useRef(null)
  const main = useRef(null)

  useEffect(() => {
    const mobile = window.matchMedia('(max-width: 900px)')
    function resetMenu() {
      setMobileOpen(false)
      setCollapsed(false)
    }
    mobile.addEventListener('change', resetMenu)
    return () => mobile.removeEventListener('change', resetMenu)
  }, [])

  useEffect(() => {
    if (mobileOpen) closeButton.current?.focus()
  }, [mobileOpen])

  const previousSearch = useRef(location.search)
  useEffect(() => {
    if (previousSearch.current !== location.search) {
      previousSearch.current = location.search
      main.current?.focus({ preventScroll: true })
      window.scrollTo({ top: 0, behavior: 'instant' })
    }
  }, [location.search])

  function closeMenu({ restoreFocus = true } = {}) {
    setMobileOpen(false)
    if (restoreFocus) requestAnimationFrame(() => menuTrigger.current?.focus())
  }

  const crumbs = useMemo(() => {
    const parts = location.pathname.split('/').filter(Boolean)
    return parts.map((p, i) => ({
      label: p.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      to: '/' + parts.slice(0, i + 1).join('/'),
      last: i === parts.length - 1,
    }))
  }, [location.pathname])

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  const roleLabel = getRoleLabel(user?.role)
  const displayName = user?.full_name || user?.email || 'User'
  const initial = (displayName.trim()[0] || 'U').toUpperCase()

  return (
    <div className={`db-shell ${collapsed ? 'is-collapsed' : ''}`}>
      <a className="skip-link" href="#main" inert={mobileOpen}>Skip to content</a>
      {mobileOpen && <div className="db-overlay" onClick={closeMenu} />}

      <div id="dashboard-menu" className={`db-sidebar ${mobileOpen ? 'is-open' : ''}`}
        role={mobileOpen ? 'dialog' : 'complementary'} aria-modal={mobileOpen || undefined}
        aria-label="Dashboard navigation" onKeyDown={e => { if (mobileOpen && e.key === 'Escape') closeMenu() }}>
        <div className="db-sidebar-top">
          <Link to="/home" className="db-brand" aria-label="Eventify home">
            <span className="db-brand-mark"><CalendarDays size={18} /></span>
            {!collapsed && <span className="db-brand-name">Eventify</span>}
          </Link>
          {mobileOpen && <button ref={closeButton} type="button" className="db-icon-btn" aria-label="Close menu" onClick={closeMenu}><X size={20} /></button>}
          <button
            type="button"
            className="db-collapse-btn"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          </button>
        </div>

        <div className="db-sidebar-section">
          {!collapsed && <p className="db-sidebar-label">{roleLabel} Portal</p>}
          <nav className="db-nav" aria-label="Dashboard sections">
            {navItems.map((item) => {
              const Icon = item.icon || LayoutDashboard
              const active = typeof item.active === 'boolean'
                ? item.active
                : location.pathname === item.to
              const className = `db-nav-item ${active ? 'active' : ''}`
              const content = (
                <>
                  <span className="db-nav-icon"><Icon size={19} /></span>
                  {!collapsed && <span className="db-nav-text">{item.label}</span>}
                </>
              )
              if (item.onClick) {
                return (
                  <button key={item.key || item.label} type="button" className={className} aria-label={item.label} aria-current={active ? 'page' : undefined} onClick={(event) => {
                    setMobileOpen(false)
                    item.onClick(event)
                  }}>
                    {content}
                  </button>
                )
              }
              return (
                <Link key={item.key || item.to || item.label} to={item.to} className={className} aria-label={item.label}
                  aria-current={active ? 'page' : undefined} onClick={() => setMobileOpen(false)}>
                  {content}
                </Link>
              )
            })}
          </nav>
        </div>

        <div className="db-sidebar-bottom">
          <Link to="/explore" className="db-nav-item" aria-label="Explore Events">
            <span className="db-nav-icon"><Search size={19} /></span>
            {!collapsed && <span className="db-nav-text">Explore Events</span>}
          </Link>
          <button type="button" className="db-nav-item" aria-label="Log out" onClick={handleLogout}>
            <span className="db-nav-icon"><LogOut size={19} /></span>
            {!collapsed && <span className="db-nav-text">Log out</span>}
          </button>
        </div>
      </div>

      <div className="db-main" inert={mobileOpen}>
        <header className="db-topbar">
          <div className="db-topbar-left">
            <button ref={menuTrigger} type="button" className="db-mobile-toggle" onClick={() => setMobileOpen(true)} aria-label="Open menu" aria-controls="dashboard-menu" aria-expanded={mobileOpen}>
              <Menu size={20} />
            </button>
            <nav className="db-breadcrumbs" aria-label="Breadcrumb">
              <Link to="/home">Home</Link>
              {crumbs.map((c) => (
                <span key={c.to} className="db-breadcrumb-sep">
                  <span className="db-breadcrumb-slash">/</span>
                  {c.last ? <span className="db-breadcrumb-current">{c.label}</span> : <Link to={c.to}>{c.label}</Link>}
                </span>
              ))}
            </nav>
          </div>
          <div className="db-topbar-right">
            <Link to="/explore" className="db-topbar-link">Explore</Link>
            <button type="button" className="db-icon-btn" aria-label="Notifications" onClick={() => navigate('/attendee?section=notifications')}>
              <Bell size={18} />
            </button>
            <div className="db-user-menu" {...account.containerProps}>
              <button type="button" className="db-user-trigger" {...account.triggerProps}>
                <span className="db-avatar" aria-hidden="true">{initial}</span>
                <span className="sr-only">Account for </span>
                <span className="db-user-meta">
                  <span className="db-user-name">{displayName}</span>
                  <span className="db-user-role">{roleLabel}</span>
                </span>
                <ChevronDown size={16} className="db-user-caret" />
              </button>
              {account.open && (
                <div className="db-dropdown" role="menu" aria-label="Account" onClick={account.close}>
                  <div className="db-dropdown-head" aria-hidden="true">
                    <div className="db-dropdown-name">{displayName}</div>
                    <div className="db-dropdown-email">{user?.email || ''}</div>
                  </div>
                  <Link to="/attendee/profile" className="db-dropdown-item" role="menuitem"><User size={16} /> Profile</Link>
                  <Link to={getDashboardPath(user.role)} className="db-dropdown-item" role="menuitem"><LayoutDashboard size={16} /> Dashboard</Link>
                  <button type="button" className="db-dropdown-item danger" role="menuitem" onClick={handleLogout}><LogOut size={16} /> Log out</button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main id="main" className="db-content" tabIndex={-1} ref={main}>
          <div className="db-page-header">
            <div>
              {title && <h1 className="db-page-title">{title}</h1>}
              {subtitle && <p className="db-page-subtitle">{subtitle}</p>}
            </div>
            {actions && <div className="db-page-actions">{actions}</div>}
          </div>
          {children}
        </main>
      </div>
    </div>
  )
}
