import { Link } from 'react-router-dom'
import { ShieldAlert } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'

export default function UnauthorizedPage() {
  const { user } = useAuth()
  const dashboardPath = user?.role === 'admin'
    ? '/admin'
    : user?.role === 'organizer'
      ? '/organizer'
      : '/attendee'

  return (
    <div className="container" style={{ paddingTop: 64, paddingBottom: 80 }}>
      <div className="empty-state" role="status" aria-live="polite">
        <div className="empty-state-icon">
          <ShieldAlert size={28} />
        </div>
        <p
          style={{
            fontSize: 13,
            fontWeight: 700,
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            color: 'var(--text-muted)',
            margin: 0,
          }}
        >
          403 — access denied
        </p>
        <h1 className="empty-state-title" style={{ fontSize: 26 }}>
          You don&rsquo;t have access to this page
        </h1>
        <p className="empty-state-text">
          This area is for a different account role. You&rsquo;re signed in
          {user?.email ? ` as ${user.email}` : ''} — head to your own
          dashboard or back to browsing events.
        </p>
        <div
          style={{
            marginTop: 24,
            display: 'flex',
            gap: 12,
            flexWrap: 'wrap',
            justifyContent: 'center',
          }}
        >
          <Link className="btn btn-primary" to={dashboardPath}>
            My dashboard
          </Link>
          <Link className="btn btn-outline" to="/explore">
            Browse events
          </Link>
        </div>
      </div>
    </div>
  )
}
