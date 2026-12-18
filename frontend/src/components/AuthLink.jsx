import { Link, useLocation } from 'react-router-dom'

// Keep the original destination when switching between sign-in and registration.
export default function AuthLink(props) {
  const location = useLocation()
  const from = location.pathname.startsWith('/event/') ? location : location.state?.from
  return <Link {...props} state={from ? { from } : null} />
}
