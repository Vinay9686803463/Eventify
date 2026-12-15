import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Mail, CalendarDays, CheckCircle } from 'lucide-react'
import { authApi } from '../../api/client'
import Container from '../../components/ui/Container'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await authApi.forgotPassword(email.trim())
      setSent(true)
    } catch {
      // Generic handling: never reveal whether the account exists.
      setSent(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-page">
      <Container className="max-w-md">
        <div className="bg-[var(--bg-card)] border border-[var(--border)] rounded-2xl p-8" style={{ background: '#fff' }}>
          <div className="auth-header">
            <Link to="/" className="brand" style={{ justifyContent: 'center' }}>
              <div className="brand-mark"><CalendarDays size={20} /></div>
              <div className="brand-name">Event<span>ify</span></div>
            </Link>
            <h1>Forgot your password?</h1>
            <p>Enter your account email and we’ll arrange a secure reset link.</p>
          </div>

          {sent ? (
            <div style={{ textAlign: 'center', padding: '12px 0 4px' }}>
              <CheckCircle size={36} color="#059669" style={{ margin: '0 auto 10px' }} />
              <p style={{ color: 'var(--text-muted)', lineHeight: 1.7 }}>
                If an account with that email exists, a password reset link will be sent when email delivery is configured.
                The link expires in 15 minutes and can be used once.
              </p>
              <p style={{ marginTop: 16 }}>
                <Link to="/login" style={{ color: 'var(--primary)', fontWeight: 600 }}>Back to sign in</Link>
              </p>
            </div>
          ) : (
            <form className="auth-form" onSubmit={handleSubmit}>
              {error && <div className="alert alert-error">{error}</div>}
              <div>
                <label className="field-label" htmlFor="forgot-email">Email address</label>
                <div className="input-with-icon">
                  <Mail className="input-icon" />
                  <input id="forgot-email" className="input" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
                </div>
              </div>
              <button type="submit" className="btn btn-primary btn-block" disabled={busy} style={{ padding: '14px 20px' }}>
                {busy ? 'Sending…' : 'Send reset link'}
              </button>
              <p className="auth-footer">
                Remembered it? <Link to="/login">Sign in</Link>
              </p>
            </form>
          )}
        </div>
      </Container>
    </div>
  )
}
