import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Lock, CalendarDays, CheckCircle, AlertCircle } from 'lucide-react'
import { authApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import useEmailToken from './useEmailToken'

export default function ResetPasswordPage() {
  const token = useEmailToken()
  const { clearSession } = useAuth()
  const navigate = useNavigate()
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!done) return
    const timeout = setTimeout(() => navigate('/login', { replace: true }), 1500)
    return () => clearTimeout(timeout)
  }, [done, navigate])

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (busy || done) return
    setError('')
    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters.')
      return
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }
    setBusy(true)
    try {
      await authApi.resetPassword(token, newPassword)
      clearSession()
      setNewPassword('')
      setConfirmPassword('')
      setDone(true)
    } catch (err) {
      const status = err.response?.status
      if (status === 400 || status === 422) setError('This reset link is invalid or has expired. Request a new one.')
      else if (status === 429) setError('Too many attempts. Please wait before trying again.')
      else setError('Could not confirm the password change. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
          <div className="auth-header">
            <Link to="/home" className="brand" style={{ justifyContent: 'center' }}>
              <div className="brand-mark"><CalendarDays size={20} /></div>
              <div className="brand-name">Event<span>ify</span></div>
            </Link>
            <h1>Reset your password</h1>
            <p>Choose a new password for your Eventify account.</p>
          </div>

          {done ? (
            <div role="status" style={{ textAlign: 'center', padding: '12px 0 4px' }}>
              <CheckCircle size={36} color="#059669" style={{ margin: '0 auto 10px' }} />
              <p style={{ color: 'var(--text-muted)' }}>Password updated. Redirecting to sign in…</p>
            </div>
          ) : !token ? (
            <div>
              <div className="alert alert-error" role="alert" style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>No reset token was provided. Open the link from your reset email, or request a new one.</span>
              </div>
              <Link to="/forgot-password" className="btn btn-primary btn-block">Request a new reset link</Link>
            </div>
          ) : (
            <form className="auth-form" onSubmit={handleSubmit}>
              {error && (
                <div className="alert alert-error" role="alert" style={{ display: 'flex', gap: 8 }}>
                  <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{error}</span>
                </div>
              )}
              <div>
                <label className="field-label" htmlFor="reset-new">New password</label>
                <div className="input-with-icon">
                  <Lock className="input-icon" />
                  <input id="reset-new" className="input" type="password" autoComplete="new-password" required minLength={8} maxLength={128} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
                </div>
              </div>
              <div>
                <label className="field-label" htmlFor="reset-confirm">Confirm new password</label>
                <div className="input-with-icon">
                  <Lock className="input-icon" />
                  <input id="reset-confirm" className="input" type="password" autoComplete="new-password" required value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
                </div>
              </div>
              <button type="submit" className="btn btn-primary btn-block" disabled={busy} style={{ padding: '14px 20px' }}>
                {busy ? 'Updating…' : 'Set new password'}
              </button>
              {error && <Link className="auth-footer" to="/forgot-password">Request a new reset link</Link>}
            </form>
          )}
      </div>
    </div>
  )
}
