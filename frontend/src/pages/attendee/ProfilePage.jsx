import { useAuth } from '../../context/AuthContext'
import Container from '../../components/ui/Container'
import { User, Mail, Shield } from 'lucide-react'

const ProfilePage = () => {
  const { user } = useAuth()

  return (
    <section className="min-h-[calc(100vh-64px)] py-10">
      <Container className="max-w-2xl">
        <div className="mb-8">
          <p className="text-[var(--ac)] font-medium mb-2">Account</p>
          <h1 className="text-3xl font-bold">Profile</h1>
        </div>
        <div className="bg-[var(--bg-card)] border border-[var(--border)] rounded-2xl p-8 space-y-6">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-full bg-[var(--ac-soft)] flex items-center justify-center">
              <User className="w-6 h-6 text-[var(--ac)]" />
            </div>
            <div>
              <div className="font-semibold text-lg">{user?.full_name || 'User'}</div>
              <div className="text-[var(--fc-muted)] text-sm capitalize">{user?.role || 'attendee'}</div>
            </div>
          </div>
          <div className="border-t border-[var(--border)] pt-6 space-y-4">
            <div className="flex items-center gap-3 text-sm">
              <Mail className="w-4 h-4 text-[var(--fc-muted)]" />
              <span className="text-[var(--fc-muted)]">Email:</span>
              <span>{user?.email || '—'}</span>
            </div>
            <div className="flex items-center gap-3 text-sm">
              <Shield className="w-4 h-4 text-[var(--fc-muted)]" />
              <span className="text-[var(--fc-muted)]">Role:</span>
              <span className="capitalize">{user?.role || 'attendee'}</span>
            </div>
          </div>
        </div>
      </Container>
    </section>
  )
}

export default ProfilePage
