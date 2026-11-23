// "Street photos of this place" in the point card (fusion phase 8, stage 3): the shell that stays in the card (the
// press, its words and the section's live region), and its body (StreetPhotosBody.tsx), a chunk of its own loaded
// at the first press. Nothing is sent before a press; each press is one search, for this point only, and none is
// remembered: the card is made anew for each point. The press stays where it is, so the keyboard's focus does too.

import { lazy, Suspense, useCallback, useState } from "react";
import { ErrorBoundary, reloadRemedy } from "../ui/ErrorBoundary";
import { ASKING_WORDS, PRESS_WORDS } from "./words";

const StreetPhotosBody = lazy(() => import("./StreetPhotosBody"));
const RELOAD_SECTION = reloadRemedy("it");

type Phase = "idle" | "asking" | "found" | "failed";
const LABELS: Record<Phase, string> = { idle: "Find street photos", asking: "Find street photos", found: "Search again", failed: "Try again" };

export function StreetPhotosSection({ lat, lon }: { lat: number; lon: number }) {
  const [asks, setAsks] = useState(0);
  const [phase, setPhase] = useState<Phase>("idle");
  const [status, setStatus] = useState("");
  const onSettled = useCallback((found: boolean, words: string) => { setPhase(found ? "found" : "failed"); setStatus(words); }, []);
  const onStatus = useCallback((words: string) => setStatus(words), []);
  // The section's chunk failed to arrive, or it stopped while drawing: say so, and keep the press usable.
  const onBroken = useCallback(() => { setPhase("failed"); setStatus("This section could not be shown."); }, []);
  const asking = phase === "asking";
  const press = () => {
    if (asking) return;
    setPhase("asking");
    setStatus(ASKING_WORDS);
    setAsks((n) => n + 1);
  };
  return (
    <details className="deeper street-section">
      <summary>Street photos of this place</summary>
      <div className="deeper-body">
        <p className="small">{PRESS_WORDS}</p>
        <div className="card-actions">
          {/* Never disabled (a disabled button may lose the keyboard's focus): while asking, a press does nothing. */}
          <button type="button" className="tile-button" aria-disabled={asking} onClick={press}>{LABELS[phase]}</button>
        </div>
        {/* One live region, always there; only its words change. The body shows the same words in place. */}
        <p role="status" className="visually-hidden">{status}</p>
        {asks > 0 && (
          <ErrorBoundary key={asks} part="This section" remedy={RELOAD_SECTION} onError={onBroken}>
            <Suspense fallback={<p className="drawer-note" aria-hidden="true">Loading this section…</p>}>
              <StreetPhotosBody key={asks} lat={lat} lon={lon} onSettled={onSettled} onStatus={onStatus} />
            </Suspense>
          </ErrorBoundary>
        )}
      </div>
    </details>
  );
}
