import { CalendarX2 } from 'lucide-react'

export default function EmptyState({
  icon: Icon = CalendarX2,
  title = 'Nothing here yet',
  message = 'There’s no data to display right now.',
  action = null,
  standalone = false,
}) {
  const Heading = standalone ? 'h1' : 'h3'
  return (
    <div className="empty-state" role={standalone ? 'alert' : 'status'}>
      <div className="empty-state-icon">
        <Icon size={28} />
      </div>
      <Heading className="empty-state-title">{title}</Heading>
      <p className="empty-state-text">{message}</p>
      {action && <div style={{ marginTop: 20 }}>{action}</div>}
    </div>
  )
}
