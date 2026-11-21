// If a page throws while rendering, say so in words instead of leaving a blank screen. Nothing is reported
// anywhere: the visitor sees the message, and the page offers to try again.

import { Component, type ReactNode } from "react";

type Props = { children: ReactNode };
type State = { error: Error | null };

/** React only catches render errors in a class component; this is the one class in the app. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="error-box" role="alert">
        <p>This page stopped: {error.message}. Nothing is shown rather than a half-drawn globe.</p>
        <button type="button" className="plate-button" onClick={() => this.setState({ error: null })}>Try again</button>
      </div>
    );
  }
}
