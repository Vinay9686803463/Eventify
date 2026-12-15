import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CalendarDays, CheckCircle, AlertCircle, Loader2 } from 'lucide-react'
import { authApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import Container from '../../components/ui/Container'

export default function VerifyEmailPage() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') || ''
  const { refreshUser } = useAuth()
  const [state, setState] = useState(token ? 'working' : 'missing')

  useEffect(() => {
    if (!token) return
    let mounted = true
    authApi.confirmVerification(token)
      .then(async () => {
        if (!mounted) return
        setState('done')
        await refreshUser()
      })
      .catch(() => { if (mounted) setState('failed') })
    return () => { mounted = false }
  }, [token, refreshUser])

  return (
    <div className="auth-page">
      <Container className="max-w-md">
        <div className="bg-[var(--bg-card)] border border-[var(--border)] rounded-2xl p-8" style={{ background: '#fff' }}>
          <div className="auth-header">
            <Link to="/" className="brand" style={{ justifyContent: 'center' }}>
              <div className="brand-mark"><CalendarDays size={20} /></div>
              <div className="brand-name">Event<span>ify</span></div>
            </Link>
            <h1>Verify your email</h1>
          </div>

          {state === 'working' && (
            <p style={{ textAlign: 'center', color: 'var(--text-muted)', display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'center' }}>
              <Loader2 size={18} className="animate-spin" /> Confirming your email…
            </p>
          )}
          {state === 'done' && (
            <div style={{ textAlign: 'center' }}>
              <CheckCircle size={36} color="#059669" style={{ margin: '0 auto 10px' }} />
              <p style={{ color: 'var(--text-muted)', lineHeight: 1.7 }}>Your email is verified. Thank you!</p>
              <p style={{ marginTop: 16 }}>
                <Link to="/attendee" style={{ color: 'var(--primary)', fontWeight: 600 }}>Go to your dashboard</Link>
              </p>
            </div>
          )}
          {state === 'failed' && (
            <div>
              <div className="alert alert-error" style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>This verification link is invalid or has expired. Sign in and request a new one from your profile.</span>
              </div>
              <Link to="/login" className="btn btn-primary btn-block">Sign in</Link>
            </div>
          )}
          {state === 'missing' && (
            <div>
              <div className="alert alert-error" style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>No verification token was provided. Open the link from your verification email.</span>
              </div>
              <Link to="/attendee/profile" className="btn btn-primary btn-block">Go to profile</Link>
            </div>
          )}
        </div>
      </Container>
    </div>
  )
}
