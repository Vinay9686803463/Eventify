import { useAuth } from '../../context/AuthContext'
import DashboardLayout from '../../components/layout/DashboardLayout'
import { Home, CalendarCheck2, Ticket, User, Compass, Bell, Heart, Settings } from 'lucide-react'

const NAV = [
  { key: 'overview', label: 'Overview', icon: Home, to: '/attendee' },
  { key: 'explore', label: 'Explore Events', icon: Compass, to: '/explore' },
  { key: 'registrations', label: 'My Registrations', icon: CalendarCheck2, to: '/attendee' },
  { key: 'tickets', label: 'My Tickets', icon: Ticket, to: '/attendee' },
  { key: 'saved', label: 'Saved Events', icon: Heart, to: '/attendee' },
  { key: 'notifications', label: 'Notifications', icon: Bell, to: '/attendee' },
  { key: 'profile', label: 'My Profile', icon: User, to: '/attendee/profile', active: true },
  { key: 'settings', label: 'Settings', icon: Settings, to: '/attendee' },
]

export default function ProfilePage() {
  const { user } = useAuth()
  return (
    <DashboardLayout
      title="My profile"
      subtitle="Your Eventify account information."
      navItems={NAV}
    >
      <div className="db-panel" style={{ maxWidth: 760 }}>
        <div className="db-panel-header">
          <div>
            <h2 className="db-panel-title">Account details</h2>
            <p className="db-panel-subtitle">Personal information associated with your account.</p>
          </div>
        </div>
        <div className="db-panel-body">
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 24 }}>
            <div className="db-avatar" style={{ width: 56, height: 56, fontSize: 20, borderRadius: 16 }}>
              {(user?.full_name || user?.email || 'U').trim()[0].toUpperCase()}
            </div>
            <div>
              <div style={{ fontSize: 18, fontWeight: 700, color: '#18212F' }}>{user?.full_name || 'User'}</div>
              <div style={{ fontSize: 14, color: '#64748B' }}>{user?.email || '—'}</div>
            </div>
          </div>
          <div style={{ display: 'grid', gap: 18, gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
            <div><div className="db-table-muted" style={{ marginBottom: 4 }}>Full name</div><div className="db-table-primary">{user?.full_name || '—'}</div></div>
            <div><div className="db-table-muted" style={{ marginBottom: 4 }}>Email</div><div className="db-table-primary">{user?.email || '—'}</div></div>
            <div><div className="db-table-muted" style={{ marginBottom: 4 }}>Role</div><div><span className="db-badge purple" style={{ textTransform: 'capitalize' }}>{user?.role || 'attendee'}</span></div></div>
            <div><div className="db-table-muted" style={{ marginBottom: 4 }}>Account status</div><div><span className="db-badge green">Active</span></div></div>
          </div>
        </div>
      </div>
    </DashboardLayout>
  )
}
