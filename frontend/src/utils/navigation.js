export function getDashboardPath(role) {
  if (role === 'admin') return '/admin'
  if (role === 'organizer') return '/organizer'
  return '/attendee'
}
