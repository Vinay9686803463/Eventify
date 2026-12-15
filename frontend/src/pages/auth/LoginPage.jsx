import { useState, useEffect } from 'react'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { Mail, Lock, Eye, EyeOff, AlertCircle, CheckCircle } from 'lucide-react'
import Container from '../../components/ui/Container'

const LoginPage = () => {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  const { login, user } = useAuth()

  useEffect(() => {
    if (user) {
      const from = location.state?.from?.pathname
      if (from) navigate(from, { replace: true })
    }
  }, [user, navigate, location.state])

  const handleLogin = async (e) => {
    e.preventDefault()
    setIsLoading(true)
    setError('')
    try {
      await login({ email, password })
      setSuccess(true)
      setTimeout(() => {
        const from = location.state?.from?.pathname || '/'
        navigate(from, { replace: true })
      }, 800)
    } catch (err) {
      setError(err?.message || 'Login failed. Please check your credentials.')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <section className="min-h-[calc(100vh-64px)] flex items-center py-12">
      <Container className="max-w-md">
        <div className="bg-[var(--bg-card)] border border-[var(--border)] rounded-2xl p-8">
          {success ? (
            <div className="text-center py-6">
              <CheckCircle className="w-10 h-10 text-green-400 mx-auto mb-3" />
              <h2 className="text-2xl font-bold mb-2">Welcome back</h2>
              <p className="text-[var(--fc-muted)]">You’re signed in. Redirecting...</p>
            </div>
          ) : (
            <>
              <div className="mb-8">
                <p className="text-[var(--ac)] font-medium mb-2">Account</p>
                <h1 className="text-3xl font-bold mb-2">Log in to Eventify</h1>
                <p className="text-[var(--fc-muted)]">Manage your events, tickets, and registrations.</p>
              </div>

              {error && (
                <div className="mb-5 p-3 rounded-lg border border-red-500/30 bg-red-500/10 text-red-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span className="text-sm">{error}</span>
                </div>
              )}

              <form onSubmit={handleLogin} className="space-y-5">
                <label className="block">
                  <span className="text-sm text-[var(--fc-muted)] block mb-2">Email</span>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[var(--fc-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full bg-[var(--bg)] border border-[var(--border)] rounded-lg px-3 py-2.5 pl-10 focus:outline-none focus:border-[var(--ac)]"
                      placeholder="you@example.com"
                      required
                    />
                  </div>
                </label>

                <label className="block">
                  <span className="text-sm text-[var(--fc-muted)] block mb-2">Password</span>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[var(--fc-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full bg-[var(--bg)] border border-[var(--border)] rounded-lg px-3 py-2.5 pl-10 pr-10 focus:outline-none focus:border-[var(--ac)]"
                      placeholder="Enter your password"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--fc-muted)] hover:text-[var(--fc)]"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </label>

                <button type="submit" disabled={isLoading} className="btn btn-primary w-full justify-center">
                  {isLoading ? 'Signing in...' : 'Sign in'}
                </button>
              </form>

              <p className="mt-6 text-sm text-[var(--fc-muted)] text-center">
                Don’t have an account?{' '}
                <Link to="/register" className="text-[var(--ac)] hover:underline">Create one</Link>
              </p>
            </>
          )}
        </div>
      </Container>
    </section>
  )
}

export default LoginPage
