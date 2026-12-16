import { AlertCircle, RefreshCw } from 'lucide-react'

export default function ErrorState({
  title = 'Something went wrong',
  message = 'We couldn’t load this content. Please try again.',
  onRetry,
}) {
  return (
    <div className="empty-state error-state" role="alert">
      <div className="empty-state-icon error">
        <AlertCircle size={28} />
      </div>
      <h3 className="empty-state-title">{title}</h3>
      <p className="empty-state-text">{message}</p>
      {onRetry && (
        <div style={{ marginTop: 20 }}>
          <button type="button" className="btn btn-outline" onClick={onRetry}>
            <RefreshCw size={16} /> Try again
          </button>
        </div>
      )}
    </div>
  )
}
