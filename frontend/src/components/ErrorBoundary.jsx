import { Component } from 'react'

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }

  componentDidCatch(error, info) {
    console.error('UI error:', error, info)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--bg)] text-[var(--fc)]">
          <div className="max-w-lg w-full bg-[var(--bg-card)] border border-[var(--border)] rounded-2xl p-8 text-center">
            <h1 className="text-2xl font-bold mb-3">Something went wrong</h1>
            <p className="text-[var(--fc-muted)] mb-6">
              The page hit an unexpected error. Please refresh or return home.
            </p>
            <pre className="text-left text-xs text-red-300 bg-black/30 p-3 rounded mb-6 overflow-auto max-h-40">
              {String(this.state.error?.message || this.state.error || 'Unknown error')}
            </pre>
            <div className="flex gap-3 justify-center">
              <button className="btn btn-primary" onClick={() => window.location.reload()}>Reload</button>
              <a className="btn btn-secondary" href="/home">Go home</a>
            </div>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
