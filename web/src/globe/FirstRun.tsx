// The first thing a visitor reads: what is happening on Earth right now, if anything big is, and what they can do
// here. Gone once they have opened anything, and remembered.

import { Icon } from "../ui/Icon";

const KEY = "eoatlas.first-run-seen";

export function firstRunSeen(): boolean {
  try { return window.localStorage.getItem(KEY) === "1"; } catch { return false; }
}

export function rememberFirstRun(): void {
  try { window.localStorage.setItem(KEY, "1"); } catch { /* private mode: the hint just shows again next time */ }
}

/** A live event to point at: the hook that makes a first visit worth more than a spinning globe. */
export type Lead = { title: string; line: string; onOpen: () => void };

export function FirstRun({ lead, onSatellites, onDismiss }: { lead: Lead | null; onSatellites: () => void; onDismiss: () => void }) {
  return (
    <div className="first-run" role="note" aria-label="How to explore">
      <p className="first-run-text">
        {lead && <><strong>Live now: {lead.title}</strong>{" "}<span>{lead.line}</span>{" "}</>}
        {lead ? <span>Click any satellite, or anywhere on Earth.</span> : <strong>Click any satellite, or anywhere on Earth.</strong>}
        {!lead && <>{" "}<span>Every marker opens a card: what it is, what it sees, and how sure we are.</span></>}
      </p>
      {lead
        ? <button type="button" className="sign-button small" onClick={lead.onOpen}><Icon name="eye" size={18} /><span>See it from orbit</span></button>
        : <button type="button" className="tile-button" onClick={onSatellites}><Icon name="satellite" size={16} /> List them</button>}
      <button type="button" className="tile-button icon-only" onClick={onDismiss} aria-label="Dismiss the hint"><Icon name="close" size={16} /></button>
    </div>
  );
}
