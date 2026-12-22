import { Component, type ReactNode } from 'react'

/** Keeps one broken screen from taking down the shell and the open connection. */
export class Boundary extends Component<{ message: string; retry: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="page">
        <div className="notice t-error" role="alert"><div>{this.props.message}</div><button onClick={() => this.setState({ failed: false })}>{this.props.retry}</button></div>
      </div>
    )
  }
}
