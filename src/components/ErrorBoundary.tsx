import { Component, type ReactNode } from 'react'
import { reportError } from '../lib/errorReport'
import { Button, Card } from './ui'

/** Shows a way out instead of a blank page when something crashes while drawing. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error: unknown) { reportError(error) }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <Card>
        <h2>Something went wrong</h2>
        <p role="alert">This page could not be shown. Your saved orders are not affected.</p>
        <Button onClick={() => window.location.reload()}>Reload</Button>
      </Card>
    )
  }
}
