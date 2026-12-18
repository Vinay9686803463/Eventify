import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Mail, Lock, Eye, EyeOff, CalendarDays, User } from 'lucide-react'
import AuthLink from '../../components/AuthLink'
import { useAuth } from '../../context/AuthContext'
import { authApi } from '../../api/client'

export default function RegisterPage() {
  const { login } = useAuth()
  const { state } = useLocation()
  const navigate = useNavigate()
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setSuccess('')

    if (!fullName.trim() || !email.trim() || !password) {
      setError('Please fill in all required fields.')
      return
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.')
      return
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    setLoading(true)
    try {
      await authApi.register({
        full_name: fullName.trim(),
        email: email.trim(),
        password,
      })
      setSuccess('Account created successfully. Signing you in...')
      try {
        // PublicOnlyRoute handles the destination, just as it does on sign-in.
        await login({ email: email.trim(), password })
      } catch {
        // Registration succeeded but auto-login failed; send to login.
        navigate('/login', { state, replace: true })
      }
    } catch (err) {
      const msg = err?.response?.data?.detail || err?.message || 'Unable to create your account. Please try again.'
      setError(typeof msg === 'string' ? msg : 'Unable to create your account. Please try again.')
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
          <h1>Create your account</h1>
          <p>Join Eventify to discover events and start booking unforgettable experiences.</p>
        </div>

        {error && <div className="alert alert-error" role="alert" style={{ marginBottom: 18 }}>{error}</div>}
        {success && <div className="alert alert-success" role="status" style={{ marginBottom: 18 }}>{success}</div>}

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          <div>
            <label className="field-label" htmlFor="reg-name">Full name</label>
            <div className="input-with-icon">
              <User className="input-icon" />
              <input
                id="reg-name"
                className="input"
                type="text"
                autoComplete="name"
                placeholder="Your full name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
            </div>
          </div>

          <div>
            <label className="field-label" htmlFor="reg-email">Email address</label>
            <div className="input-with-icon">
              <Mail className="input-icon" />
              <input
                id="reg-email"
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
            <label className="field-label" htmlFor="reg-password">Password</label>
            <div className="input-with-icon" style={{ position: 'relative' }}>
              <Lock className="input-icon" />
              <input
                id="reg-password"
                className="input"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Create a password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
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
            <p className="field-hint">Must be at least 8 characters.</p>
          </div>

          <div>
            <label className="field-label" htmlFor="reg-confirm">Confirm password</label>
            <div className="input-with-icon">
              <Lock className="input-icon" />
              <input
                id="reg-confirm"
                className="input"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Confirm your password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
            </div>
          </div>

          <button type="submit" className="btn btn-primary btn-block" disabled={loading} style={{ marginTop: 6, padding: '14px 20px' }}>
            {loading ? 'Creating account...' : 'Create Account'}
          </button>
        </form>

        <p className="auth-footer">
          Already have an account? <AuthLink to="/login">Sign in</AuthLink>
        </p>
      </div>
    </div>
  )
}
