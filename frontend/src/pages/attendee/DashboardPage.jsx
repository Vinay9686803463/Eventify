import { useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import Container from '../../components/ui/Container'
import { Home, Folder, Ticket, User, Calendar } from 'lucide-react'

const AttendeeDashboard = () => {
  const { user } = useAuth()
  const [section, setSection] = useState('overview')

  const navItems = [
    { key: 'overview', label: 'Overview', icon: Home },
    { key: 'registrations', label: 'My Registrations', icon: Folder },
    { key: 'tickets', label: 'My Tickets', icon: Ticket },
    { key: 'profile', label: 'Profile', icon: User },
  ]

  return (
    <section className="min-h-[calc(100vh-64px)] py-10">
      <Container>
        <div className="mb-8">
          <p className="text-[var(--ac)] font-medium mb-2">Attendee</p>
          <h1 className="text-3xl font-bold">Dashboard</h1>
          <p className="text-[var(--fc-muted)] mt-2">Welcome back{user?.full_name ? `, ${user.full_name}` : ''}.</p>
        </div>

        <div className="flex flex-wrap gap-2 mb-8">
          {navItems.map((item) => (
            <button
              key={item.key}
              onClick={() => setSection(item.key)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm border transition-colors ${
                section === item.key
                  ? 'bg-[var(--ac-soft)] text-[var(--ac)] border-[var(--ac)]/30'
                  : 'bg-[var(--bg-card)] text-[var(--fc-muted)] border-[var(--border)] hover:text-[var(--fc)]'
              }`}
            >
              <item.icon className="w-4 h-4" />
              {item.label}
            </button>
          ))}
        </div>

        {section === 'overview' && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="bg-[var(--bg-card)] border border-[var(--border)] rounded-2xl p-6">
              <Calendar className="w-6 h-6 text-[var(--ac)] mb-3" />
              <div className="text-2xl font-bold">0</div>
              <div className="text-sm text-[var(--fc-muted)]">Upcoming events</div>
            </div>
            <div className="bg-[var(--bg-card)] border border-[var(--border)] rounded-2xl p-6">
              <Folder className="w-6 h-6 text-[var(--ac)] mb-3" />
              <div className="text-2xl font-bold">0</div>
              <div className="text-sm text-[var(--fc-muted)]">Registrations</div>
            </div>
            <div className="bg-[var(--bg-card)] border border-[var(--border)] rounded-2xl p-6">
              <Ticket className="w-6 h-6 text-[var(--ac)] mb-3" />
              <div className="text-2xl font-bold">0</div>
              <div className="text-sm text-[var(--fc-muted)]">Tickets</div>
            </div>
          </div>
        )}

        {section === 'registrations' && (
          <div className="bg-[var(--bg-card)] border border-[var(--border)] rounded-2xl p-8 text-center">
            <Folder className="w-10 h-10 text-[var(--fc-muted)] mx-auto mb-3" />
            <h2 className="text-xl font-semibold mb-2">No registrations yet</h2>
            <p className="text-[var(--fc-muted)]">When you register for events, they’ll show up here.</p>
          </div>
        )}

        {section === 'tickets' && (
          <div className="bg-[var(--bg-card)] border border-[var(--border)] rounded-2xl p-8 text-center">
            <Ticket className="w-10 h-10 text-[var(--fc-muted)] mx-auto mb-3" />
            <h2 className="text-xl font-semibold mb-2">No tickets yet</h2>
            <p className="text-[var(--fc-muted)]">Your tickets will appear here after registration.</p>
          </div>
        )}

        {section === 'profile' && (
          <div className="bg-[var(--bg-card)] border border-[var(--border)] rounded-2xl p-8 max-w-xl">
            <h2 className="text-xl font-semibold mb-6">Profile</h2>
            <div className="space-y-4 text-sm">
              <div>
                <div className="text-[var(--fc-muted)] mb-1">Name</div>
                <div className="font-medium">{user?.full_name || '—'}</div>
              </div>
              <div>
                <div className="text-[var(--fc-muted)] mb-1">Email</div>
                <div className="font-medium">{user?.email || '—'}</div>
              </div>
              <div>
                <div className="text-[var(--fc-muted)] mb-1">Role</div>
                <div className="font-medium capitalize">{user?.role || 'attendee'}</div>
              </div>
            </div>
          </div>
        )}
      </Container>
    </section>
  )
}

export default AttendeeDashboard
