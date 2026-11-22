// "What is watching this place?" in the point card: the shell that stays in the page (the summary and the section's
// live region), and its body (WatchingBody.tsx), a chunk of its own loaded when the section first opens, so the
// landing page does not carry it (fusion phase 6, stage 0). Opening it also asks for the satellite catalogue.

import { lazy, Suspense, useCallback, useState } from "react";
import { ErrorBoundary, reloadRemedy } from "../ui/ErrorBoundary";
import type { WatchingProps } from "./WatchingBody";

const WatchingBody = lazy(() => import("./WatchingBody"));
const RELOAD_SECTION = reloadRemedy("it");

export function WatchingSection(props: WatchingProps) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState("");
  const onStatus = useCallback((s: string) => setStatus(s), []);
  const { view } = props;
  return (
    <details className="deeper" onToggle={(e) => { const o = e.currentTarget.open; setOpen(o); if (o) view.need(); }}>
      <summary>What is watching this place?</summary>
      <div className="deeper-body">
        {/* One live region, always there; only its text changes. The body shows the same words in place. */}
        <p role="status" className="visually-hidden">{open ? status || "Loading this section…" : ""}</p>
        {open && (
          <ErrorBoundary part="This section" remedy={RELOAD_SECTION}>
            <Suspense fallback={<p className="drawer-note" aria-hidden="true">Loading this section…</p>}>
              <WatchingBody {...props} onStatus={onStatus} />
            </Suspense>
          </ErrorBoundary>
        )}
      </div>
    </details>
  );
}
