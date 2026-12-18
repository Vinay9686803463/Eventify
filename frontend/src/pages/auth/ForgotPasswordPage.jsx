import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Mail, CalendarDays, CheckCircle } from 'lucide-react'
import { authApi } from '../../api/client'
import AuthLink from '../../components/AuthLink'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await authApi.forgotPassword(email.trim())
      setSent(true)
    } catch (err) {
      const status = err.response?.status
      setError(status === 429
        ? 'Too many requests. Please wait before trying again.'
        : status === 422 ? 'Enter a valid email address.'
          : 'Could not request a reset link. Check your connection and try again.')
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
            <h1>Forgot your password?</h1>
            <p>Enter your account email to request a reset link.</p>
          </div>

          {sent ? (
            <div role="status" style={{ textAlign: 'center', padding: '12px 0 4px' }}>
              <CheckCircle size={36} color="#059669" style={{ margin: '0 auto 10px' }} />
              <p style={{ color: 'var(--text-muted)', lineHeight: 1.7 }}>
                If the account is eligible, check your inbox and spam folder for a reset link.
                The link expires in 15 minutes and can be used once.
              </p>
              <p style={{ marginTop: 16 }}>
                <AuthLink to="/login" style={{ color: 'var(--primary)', fontWeight: 600 }}>Back to sign in</AuthLink>
              </p>
            </div>
          ) : (
            <form className="auth-form" onSubmit={handleSubmit}>
              {error && <div className="alert alert-error" role="alert">{error}</div>}
              <div>
                <label className="field-label" htmlFor="forgot-email">Email address</label>
                <div className="input-with-icon">
                  <Mail className="input-icon" />
                  <input id="forgot-email" className="input" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
                </div>
              </div>
              <button type="submit" className="btn btn-primary btn-block" disabled={busy} style={{ padding: '14px 20px' }}>
                {busy ? 'Requesting…' : 'Send reset link'}
              </button>
              <p className="auth-footer">
                Remembered it? <AuthLink to="/login">Sign in</AuthLink>
              </p>
            </form>
          )}
      </div>
    </div>
  )
}
