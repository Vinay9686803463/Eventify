import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, CheckCircle, AlertCircle, Loader2 } from 'lucide-react'
import { authApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import useEmailToken from './useEmailToken'

export default function VerifyEmailPage() {
  const token = useEmailToken()
  const { user, isLoading, refreshUser } = useAuth()
  const [state, setState] = useState(token ? 'working' : 'missing')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!token || isLoading) return
    let mounted = true
    // Let StrictMode clean up its probe mount before issuing the POST.
    async function confirm() {
      if (!mounted) return
      try {
        const { data } = await authApi.confirmVerification(token)
        if (!mounted) return
        setState('done')
        if (user?.id === data.id) await refreshUser()
      } catch (err) {
        if (!mounted) return
        const status = err.response?.status
        if (status === 400 || status === 422) setState('failed')
        else setState(status === 429 ? 'limited' : 'offline')
      }
    }
    queueMicrotask(confirm)
    return () => { mounted = false }
  }, [token, refreshUser, user?.id, isLoading, attempt])

  return (
    <div className="auth-page">
      <div className="auth-card">
          <div className="auth-header">
            <Link to="/home" className="brand" style={{ justifyContent: 'center' }}>
              <div className="brand-mark"><CalendarDays size={20} /></div>
              <div className="brand-name">Event<span>ify</span></div>
            </Link>
            <h1>Verify your email</h1>
          </div>

          {state === 'working' && (
            <p role="status" style={{ textAlign: 'center', color: 'var(--text-muted)', display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'center' }}>
              <Loader2 size={18} className="animate-spin" /> Confirming your email…
            </p>
          )}
          {state === 'done' && (
            <div role="status" style={{ textAlign: 'center' }}>
              <CheckCircle size={36} color="#059669" style={{ margin: '0 auto 10px' }} />
              <p style={{ color: 'var(--text-muted)', lineHeight: 1.7 }}>Your email is verified. Thank you!</p>
              <p style={{ marginTop: 16 }}>
                <Link to={user ? '/attendee/profile' : '/login'} style={{ color: 'var(--primary)', fontWeight: 600 }}>{user ? 'Go to profile' : 'Sign in'}</Link>
              </p>
            </div>
          )}
          {(state === 'offline' || state === 'limited') && (
            <div>
              <p className="alert alert-error" role="alert">{state === 'limited'
                ? 'Too many attempts. Please wait before trying again.'
                : 'Could not confirm verification. Check your connection and try again.'}</p>
              <button className="btn btn-primary btn-block" type="button" onClick={() => { setState('working'); setAttempt((n) => n + 1) }}>Retry</button>
            </div>
          )}
          {state === 'failed' && (
            <div>
              <div className="alert alert-error" role="alert" style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>This verification link is invalid or has expired. Sign in and request a new one from your profile.</span>
              </div>
              <Link to={user ? '/attendee/profile' : '/login'} className="btn btn-primary btn-block">{user ? 'Go to profile' : 'Sign in'}</Link>
            </div>
          )}
          {state === 'missing' && (
            <div>
              <div className="alert alert-error" role="alert" style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>No verification token was provided. Open the link from your verification email.</span>
              </div>
              <Link to={user ? '/attendee/profile' : '/login'} className="btn btn-primary btn-block">{user ? 'Go to profile' : 'Sign in'}</Link>
            </div>
          )}
      </div>
    </div>
  )
}
