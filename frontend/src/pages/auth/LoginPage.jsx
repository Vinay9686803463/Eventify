import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Mail, Lock, Eye, EyeOff, CalendarDays } from 'lucide-react'
import AuthLink from '../../components/AuthLink'
import { useAuth } from '../../context/AuthContext'

export default function LoginPage() {
  const { login } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (loading) return
    setError('')
    if (!email.trim() || !password) {
      setError('Please enter your email and password.')
      return
    }
    setLoading(true)
    try {
      // PublicOnlyRoute owns the redirect, including email deep links.
      await login({ email: email.trim(), password })
    } catch (err) {
      const msg = err?.response?.data?.detail || err?.message || 'Unable to sign in. Please check your credentials.'
      setError(typeof msg === 'string' ? msg : 'Unable to sign in. Please check your credentials.')
    } finally {
      setLoading(false)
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
          <h1>Welcome back</h1>
          <p>Sign in to discover events, manage bookings, and more.</p>
        </div>

        {error && <div className="alert alert-error" role="alert" style={{ marginBottom: 18 }}>{error}</div>}

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          <div>
            <label className="field-label" htmlFor="login-email">Email address</label>
            <div className="input-with-icon">
              <Mail className="input-icon" />
              <input
                id="login-email"
                className="input"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
          </div>

          <div>
            <label className="field-label" htmlFor="login-password">Password</label>
            <div className="input-with-icon" style={{ position: 'relative' }}>
              <Lock className="input-icon" />
              <input
                id="login-password"
                className="input"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                style={{ paddingRight: 44 }}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="password-toggle"
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <button type="submit" className="btn btn-primary btn-block" disabled={loading} style={{ marginTop: 6, padding: '14px 20px' }}>
            {loading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <p style={{ marginTop: 12, textAlign: 'right' }}>
          <AuthLink to="/forgot-password" style={{ fontSize: 13, color: 'var(--primary)', fontWeight: 600 }}>Forgot password?</AuthLink>
        </p>
        <p className="auth-footer">
          Don’t have an account? <AuthLink to="/register">Create one</AuthLink>
        </p>
      </div>
    </div>
  )
}
