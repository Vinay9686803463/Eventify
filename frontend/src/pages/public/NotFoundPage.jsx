import { Link } from 'react-router-dom'
import { Compass, Search } from 'lucide-react'

export default function NotFoundPage() {
  return (
    <div className="container" style={{ paddingTop: 64, paddingBottom: 80 }}>
      <div className="empty-state" role="status" aria-live="polite">
        <div className="empty-state-icon">
          <Compass size={28} />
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
          404 — page not found
        </p>
        <h1 className="empty-state-title" style={{ fontSize: 26 }}>
          We couldn&rsquo;t find that page
        </h1>
        <p className="empty-state-text">
          The link may be outdated, the event may have ended, or the address
          might have a typo. Try searching for what you need.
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
          <Link className="btn btn-primary" to="/explore">
            <Search size={16} /> Browse events
          </Link>
          <Link className="btn btn-outline" to="/home">
            Back to home
          </Link>
        </div>
      </div>
    </div>
  )
}
