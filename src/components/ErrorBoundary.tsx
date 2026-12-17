import { Component, type ErrorInfo, type ReactNode } from 'react'
import { QueryError } from './ui'

interface ErrorBoundaryState {
  failed: boolean
}

/**
 * Top-level React error boundary that catches unexpected rendering errors
 * and offers a clean recovery action without crashing the whole tab.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { failed: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unhandled UI error:', error, info.componentStack)
  }

  render() {
    if (this.state.failed) {
      return (
        <main className="error-page">
          <QueryError retry={() => window.location.reload()} />
        </main>
      )
    }
    return this.props.children
  }
}
