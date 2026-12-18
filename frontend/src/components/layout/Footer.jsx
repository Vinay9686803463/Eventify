import { Link } from 'react-router-dom'
import { CalendarDays, Mail, MapPin, Globe } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { getDashboardPath } from '../../utils/navigation'
import AuthLink from '../AuthLink'

const footerLinks = {
  platform: [
    { label: 'Home', to: '/home' },
    { label: 'Explore Events', to: '/explore' },
    { label: 'Categories', to: '/explore?view=categories' },
  ],
  categories: [
    { label: 'Music', to: '/explore?category=music' },
    { label: 'Technology', to: '/explore?category=technology' },
    { label: 'Business', to: '/explore?category=business' },
    { label: 'Sports', to: '/explore?category=sports' },
    { label: 'Food & Drink', to: '/explore?category=food-drink' },
  ],
  organizers: [
    { label: 'Create an Event', to: '/organizer?section=create' },
    { label: 'Organizer Dashboard', to: '/organizer' },
    { label: 'Registration Management', to: '/organizer?section=registrations' },
    { label: 'Ticketing', to: '/organizer?section=tickets' },
  ],
}

const socials = [
  { label: 'Website', href: 'https://eventify.app', icon: Globe },
]

export default function Footer() {
  const { user } = useAuth()
  const dashboardPath = getDashboardPath(user?.role)
  const AccountLink = user ? Link : AuthLink
  const accountLinks = user
    ? [
        { label: 'My Dashboard', to: dashboardPath },
        { label: 'My Bookings', to: '/attendee?section=bookings' },
        { label: 'My Tickets', to: '/attendee?section=tickets' },
        { label: 'Profile', to: '/attendee/profile' },
      ]
    : [
        { label: 'Sign In', to: '/login' },
        { label: 'Register', to: '/register' },
      ]
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-grid">
          <div className="footer-brand">
            <Link to="/home" className="brand" aria-label="Eventify home">
              <div className="brand-mark">
                <CalendarDays size={20} />
              </div>
              <div className="brand-name">Event<span>ify</span></div>
            </Link>
            <p>
              Discover unforgettable experiences. Eventify makes it easy to find, book, and manage events that bring people together.
            </p>
            <div className="footer-socials">
              {socials.map(({ label, href, icon: Icon }) => (
                <a key={label} href={href} target="_blank" rel="noreferrer noopener" className="social-link" aria-label={label}>
                  <Icon size={17} />
                </a>
              ))}
            </div>
          </div>

          <div className="footer-col">
            <h2>Platform</h2>
            <ul>
              {footerLinks.platform.map((l) => <li key={l.label}><Link to={l.to}>{l.label}</Link></li>)}
              {accountLinks.map((l) => <li key={l.label}><AccountLink to={l.to}>{l.label}</AccountLink></li>)}
            </ul>
          </div>

          <div className="footer-col">
            <h2>Categories</h2>
            <ul>
              {footerLinks.categories.map((l) => <li key={l.label}><Link to={l.to}>{l.label}</Link></li>)}
            </ul>
          </div>

          <div className="footer-col">
            <h2>For Organizers</h2>
            <ul>
              {footerLinks.organizers.map((l) => <li key={l.label}><Link to={l.to}>{l.label}</Link></li>)}
            </ul>
            <div style={{ marginTop: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: 'var(--text-muted)', fontSize: 14 }}>
                <Mail size={15} /> support@eventify.app
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: 'var(--text-muted)', fontSize: 14 }}>
                <MapPin size={15} /> Available worldwide
              </span>
            </div>
          </div>
        </div>

        <div className="footer-bottom">
          <p>© {new Date().getFullYear()} Eventify. All rights reserved.</p>
          <div className="footer-bottom-links">
            <Link to="/explore">Explore</Link>
            {user ? (
              <>
                <Link to={dashboardPath}>My Dashboard</Link>
                <Link to="/attendee/profile">Profile</Link>
              </>
            ) : (
              <>
                <AuthLink to="/login">Sign in</AuthLink>
                <AuthLink to="/register">Create account</AuthLink>
              </>
            )}
          </div>
        </div>
      </div>
    </footer>
  )
}
