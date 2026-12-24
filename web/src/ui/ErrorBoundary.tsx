// If a page, or a part of one, throws while rendering, say so in words instead of leaving a blank screen. Nothing is
// reported anywhere: the visitor sees the message, and the page offers to try again, by reloading: React
// keeps a failed load, so drawing the same page again would only fail the same way.

import { Component, type ReactNode } from "react";

type Props = {
  children: ReactNode;
  /** For a part of a page, what stopped, in words ("The layers"): the rest of the page carries on. */
  part?: string;
  /** The button's own words and act, where "Try again" would not say that the whole page reloads. */
  remedy?: { label: string; sentence: string; run: () => void };
  /** Told once when the part stops, so the part's own controls can say so and stay usable. */
  onError?: (error: Error) => void;
};
type State = { error: Error | null };

/** For a part loaded as a chunk of its own: the browser does not ask again for a chunk that failed to arrive, and a
 * deploy may have renamed it, so reloading the page is what fetches the part afresh. */
export const reloadRemedy = (what: string): NonNullable<Props["remedy"]> =>
  ({ label: "Reload the page", sentence: `reloading the page fetches ${what} afresh`, run: () => window.location.reload() });

/** React only catches render errors in a class component; this is the one class in the app. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error): void {
    this.props.onError?.(error);
  }

  render(): ReactNode {
    const { error } = this.state;
    const { children, part, remedy } = this.props;
    if (!error) return children;
    const words = part
      ? `${part} could not be shown: ${error.message}. The rest of the page carries on${remedy ? `; ${remedy.sentence}` : ""}.`
      : `This page stopped: ${error.message}. Nothing is shown rather than a half-drawn globe.`;
    return (
      <div className="error-box" role="alert">
        <p>{words}</p>
        <button type="button" className="plate-button" onClick={remedy ? remedy.run : () => window.location.reload()}>
          {remedy ? remedy.label : "Try again"}
        </button>
      </div>
    );
  }
}
