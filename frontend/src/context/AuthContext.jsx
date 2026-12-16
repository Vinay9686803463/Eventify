/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useState, useEffect, useCallback } from 'react'
import { authApi } from '../api/client'

const AuthContext = createContext(null)

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}

function decodeToken(token) {
  try {
    const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
    const payload = JSON.parse(new TextDecoder().decode(bytes))
    return {
      id: Number(payload.sub) || payload.sub,
      email: payload.email,
      full_name: payload.full_name || payload.name || '',
      role: payload.role || 'attendee',
    }
  } catch {
    return null
  }
}

function readInitialAuth() {
  try {
    const stored = localStorage.getItem('token')
    if (!stored) return { token: null, user: null }
    const decoded = decodeToken(stored)
    if (!decoded) {
      localStorage.removeItem('token'); localStorage.removeItem('refresh_token')
      return { token: null, user: null }
    }
    return { token: stored, user: decoded }
  } catch {
    return { token: null, user: null }
  }
}

export const AuthProvider = ({ children }) => {
  const initial = readInitialAuth()
  const [user, setUser] = useState(initial.user)
  const [token, setToken] = useState(initial.token)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    let cancelled = false

    const finish = () => {
      if (!cancelled) setIsLoading(false)
    }

    // Case 1: a valid access token is already stored. The JWT already carries
    // id, email, full_name and role, so hydrate from it directly instead of
    // issuing a redundant /auth/me request on every mount.
    if (initial.token) {
      // State was already seeded from the stored JWT above.
      finish()
      return
    }

    // Case 2: no access token but a refresh token survives. Exchange it once
    // (single-flight in the Axios layer) to restore the session.
    const storedRefresh = (() => {
      try { return localStorage.getItem('refresh_token') } catch { return null }
    })()
    if (storedRefresh) {
      authApi.refresh({ refresh_token: storedRefresh })
        .then((res) => {
          const data = res?.data || {}
          if (!data.access_token || cancelled || localStorage.getItem('refresh_token') !== storedRefresh) return
          try {
            localStorage.setItem('token', data.access_token)
            if (data.refresh_token) localStorage.setItem('refresh_token', data.refresh_token)
          } catch { /* ignore */ }
          setToken(data.access_token)
          const decoded = decodeToken(data.access_token)
          if (decoded) setUser(decoded)
        })
        .catch(() => { /* refresh failed: remain logged out */ })
        .finally(finish)
      return () => { cancelled = true }
    }

    finish()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const login = useCallback(async (credentials) => {
    const res = await authApi.login(credentials)
    const data = res?.data || {}
    const accessToken = data.access_token || data.token
    if (!accessToken) {
      throw new Error('Login response missing access token')
    }
    localStorage.setItem('token', accessToken)
    if (data.refresh_token) localStorage.setItem('refresh_token', data.refresh_token)
    setToken(accessToken)
    const decoded = decodeToken(accessToken)
    const nextUser = decoded || { email: credentials.email, role: 'attendee' }
    setUser(nextUser)
    return { ...data, user: nextUser }
  }, [])

  const clearSession = useCallback(() => {
    try {
      localStorage.removeItem('token'); localStorage.removeItem('refresh_token')
    } catch {
      // ignore storage errors
    }
    try {
      sessionStorage.removeItem('token')
    } catch {
      // ignore storage errors
    }
    setToken(null)
    setUser(null)
    setIsLoading(false)
  }, [])

  const logout = useCallback(() => {
    authApi.logout().catch(() => {
      // ignore server logout failure
    })
    clearSession()
  }, [clearSession])

  useEffect(() => {
    window.addEventListener('eventify:session-expired', clearSession)
    return () => window.removeEventListener('eventify:session-expired', clearSession)
  }, [clearSession])

  const refreshToken = useCallback(async () => {
    try {
      const res = await authApi.refresh({ refresh_token: localStorage.getItem('refresh_token') })
      const data = res?.data || {}
      if (data.access_token) {
        localStorage.setItem('token', data.access_token)
        if (data.refresh_token) localStorage.setItem('refresh_token', data.refresh_token)
        setToken(data.access_token)
        const decoded = decodeToken(data.access_token)
        if (decoded) setUser(decoded)
        return data
      }
      throw new Error('No access token')
    } catch (err) {
      logout()
      throw err
    }
  }, [logout])

  const refreshUser = useCallback(async () => {
    try {
      if (!localStorage.getItem('token')) return null
      const res = await authApi.me()
      if (res?.data) {
        setUser((prev) => prev?.id === res.data.id ? { ...prev, ...res.data } : prev)
        return res.data
      }
    } catch {
      // Session may have expired; keep current user state.
    }
    return null
  }, [])

  return (
    <AuthContext.Provider value={{ user, token, isLoading, login, logout, clearSession, refreshToken, refreshUser }}>
      {children}
    </AuthContext.Provider>
  )
}
