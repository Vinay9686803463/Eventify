import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

export default function useEmailToken() {
  const { pathname, hash, search } = useLocation()
  // Fragments stay out of access logs. Keep previously issued query links
  // usable until they expire, and remove either form from the history entry.
  const token = new URLSearchParams(hash.slice(1)).get('token') ||
    new URLSearchParams(search).get('token') || ''
  useEffect(() => {
    if (token) window.history.replaceState(window.history.state, '', pathname)
  }, [pathname, token])
  return token
}
