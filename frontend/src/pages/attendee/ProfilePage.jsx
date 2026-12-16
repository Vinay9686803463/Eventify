import { useEffect, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { authApi } from '../../api/client'
import DashboardLayout from '../../components/layout/DashboardLayout'
import { Home, CalendarCheck2, Ticket, CreditCard, User, Compass, Bell, Heart, Settings, Lock } from 'lucide-react'

const NAV = [
  { key: 'overview', label: 'Overview', icon: Home, to: '/attendee' },
  { key: 'explore', label: 'Explore Events', icon: Compass, to: '/explore' },
  { key: 'registrations', label: 'My Registrations', icon: CalendarCheck2, to: '/attendee?section=registrations' },
  { key: 'bookings', label: 'My Bookings', icon: Ticket, to: '/attendee?section=bookings' },
  { key: 'tickets', label: 'My Tickets', icon: Ticket, to: '/attendee?section=tickets' },
  { key: 'payments', label: 'Payment History', icon: CreditCard, to: '/attendee?section=payments' },
  { key: 'saved', label: 'Saved Events', icon: Heart, to: '/attendee?section=saved' },
  { key: 'notifications', label: 'Notifications', icon: Bell, to: '/attendee?section=notifications' },
  { key: 'profile', label: 'My Profile', icon: User, to: '/attendee/profile', active: true },
  { key: 'settings', label: 'Settings', icon: Settings, to: '/attendee?section=settings' },
]

export default function ProfilePage() {
  const { user, refreshUser } = useAuth()
  const [fullName, setFullName] = useState(user?.full_name || '')
  const [profileBusy, setProfileBusy] = useState(false)
  const [profileMsg, setProfileMsg] = useState('')
  const [profileError, setProfileError] = useState('')

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordBusy, setPasswordBusy] = useState(false)
  const [passwordMsg, setPasswordMsg] = useState('')
  const [verifyBusy, setVerifyBusy] = useState(false)
  const [verifyMsg, setVerifyMsg] = useState('')
  const [statusError, setStatusError] = useState(false)
  const [passwordError, setPasswordError] = useState('')

  // Access-token claims don't include verification. Recheck on return from
  // another tab (the usual way to open the email) and after a full reload.
  useEffect(() => {
    let active = true
    async function loadStatus() {
      const profile = await refreshUser()
      if (active) setStatusError(!profile)
    }
    loadStatus()
    window.addEventListener('focus', loadStatus)
    return () => {
      active = false
      window.removeEventListener('focus', loadStatus)
    }
  }, [refreshUser])

  const resendVerification = async () => {
    if (verifyBusy || user?.email_verified) return
    setVerifyBusy(true)
    setVerifyMsg('')
    try {
      const { data } = await authApi.sendVerificationEmail()
      setVerifyMsg(data.message)
      await refreshUser()
    } catch (err) {
      setVerifyMsg(err.response?.status === 429
        ? 'Too many requests. Please wait before trying again.'
        : 'Could not request a verification email. Please try again later.')
    } finally {
      setVerifyBusy(false)
    }
  }

  const saveProfile = async (e) => {
    e.preventDefault()
    setProfileBusy(true)
    setProfileMsg('')
    setProfileError('')
    try {
      await authApi.updateMe({ full_name: fullName.trim() })
      await refreshUser()
      setProfileMsg('Profile updated successfully.')
    } catch (err) {
      const msg = err?.response?.data?.detail || 'Could not update your profile.'
      setProfileError(typeof msg === 'string' ? msg : 'Could not update your profile.')
    } finally {
      setProfileBusy(false)
    }
  }

  const changePassword = async (e) => {
    e.preventDefault()
    setPasswordMsg('')
    setPasswordError('')
    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters.')
      return
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New passwords do not match.')
      return
    }
    setPasswordBusy(true)
    try {
      await authApi.changePassword({ current_password: currentPassword, new_password: newPassword })
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setPasswordMsg('Password changed successfully. Use it the next time you sign in.')
    } catch (err) {
      const msg = err?.response?.data?.detail || 'Password change failed. Check your current password.'
      setPasswordError(typeof msg === 'string' ? msg : 'Password change failed.')
    } finally {
      setPasswordBusy(false)
    }
  }

  return (
    <DashboardLayout
      title="My profile"
      subtitle="Your Eventify account information and security."
      navItems={NAV}
    >
      <div style={{ display: 'grid', gap: 20, maxWidth: 760 }}>
        <div className="db-panel">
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
              <div style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                <div style={{ fontSize: 18, fontWeight: 700 }}>{user?.full_name || 'User'}</div>
                <div style={{ fontSize: 14, color: 'var(--text-muted)' }}>{user?.email || '—'}</div>
              </div>
            </div>

            {profileMsg && <div className="db-notice" role="status" style={{ marginBottom: 16 }}>{profileMsg}</div>}
            {profileError && <div className="db-notice warn" role="alert" style={{ marginBottom: 16 }}>{profileError}</div>}

            <form onSubmit={saveProfile} style={{ display: 'grid', gap: 16, marginBottom: 24 }}>
              <div>
                <label className="field-label" htmlFor="profile-name">Full name</label>
                <input id="profile-name" className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} required minLength={2} />
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button type="submit" className="btn btn-primary btn-sm" disabled={profileBusy}>{profileBusy ? 'Saving…' : 'Save profile'}</button>
              </div>
            </form>

            <div style={{ display: 'grid', gap: 18, gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', borderTop: '1px solid var(--border)', paddingTop: 20 }}>
              <div style={{ overflowWrap: 'anywhere' }}><div className="db-table-muted" style={{ marginBottom: 4 }}>Email</div><div className="db-table-primary">{user?.email || '—'}</div></div>
              <div><div className="db-table-muted" style={{ marginBottom: 4 }}>Role</div><div><span className="db-badge purple" style={{ textTransform: 'capitalize' }}>{user?.role || 'attendee'}</span></div></div>
              <div><div className="db-table-muted" style={{ marginBottom: 4 }}>Account status</div><div><span className="db-badge green">Active</span></div></div>
              <div>
                <div className="db-table-muted" style={{ marginBottom: 4 }}>Email verification</div>
                {user?.email_verified == null ? (
                  <span role="status">{statusError ? 'Status unavailable. Reload to try again.' : 'Checking status…'}</span>
                ) : user.email_verified ? (
                  <span className="db-badge green">Verified</span>
                ) : (
                  <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span className="db-badge amber">Not verified</span>
                    <button type="button" className="btn btn-outline btn-sm" onClick={resendVerification} disabled={verifyBusy}>
                      {verifyBusy ? 'Sending…' : 'Resend verification email'}
                    </button>
                  </span>
                )}
                {verifyMsg && !user?.email_verified && <p role="status" style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 6 }}>{verifyMsg}</p>}
              </div>
            </div>
          </div>
        </div>

        <div className="db-panel">
          <div className="db-panel-header">
            <div>
              <h2 className="db-panel-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Lock size={18} /> Security</h2>
              <p className="db-panel-subtitle">Change your password. Your current session stays signed in.</p>
            </div>
          </div>
          <div className="db-panel-body">
            {passwordMsg && <div className="db-notice" role="status" style={{ marginBottom: 16 }}>{passwordMsg}</div>}
            {passwordError && <div className="db-notice warn" role="alert" style={{ marginBottom: 16 }}>{passwordError}</div>}
            <form onSubmit={changePassword} style={{ display: 'grid', gap: 16, maxWidth: 480 }}>
              <div>
                <label className="field-label" htmlFor="pw-current">Current password</label>
                <input id="pw-current" className="input" type="password" autoComplete="current-password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
              </div>
              <div>
                <label className="field-label" htmlFor="pw-new">New password</label>
                <input id="pw-new" className="input" type="password" autoComplete="new-password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
                <p className="field-hint">At least 8 characters.</p>
              </div>
              <div>
                <label className="field-label" htmlFor="pw-confirm">Confirm new password</label>
                <input id="pw-confirm" className="input" type="password" autoComplete="new-password" required value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
              </div>
              <button type="submit" className="btn btn-primary btn-sm" style={{ justifySelf: 'start' }} disabled={passwordBusy}>
                {passwordBusy ? 'Changing…' : 'Change password'}
              </button>
            </form>
          </div>
        </div>
      </div>
    </DashboardLayout>
  )
}
