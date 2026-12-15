import { CalendarX2 } from 'lucide-react'

export default function EmptyState({
  icon: Icon = CalendarX2,
  title = 'Nothing here yet',
  message = 'There’s no data to display right now.',
  action = null,
}) {
  return (
    <div className="empty-state">
      <div className="empty-state-icon">
        <Icon size={28} />
      </div>
      <h3 className="empty-state-title">{title}</h3>
      <p className="empty-state-text">{message}</p>
      {action && <div style={{ marginTop: 20 }}>{action}</div>}
    </div>
  )
}
