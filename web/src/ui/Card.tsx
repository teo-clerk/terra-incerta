// The one card on the right of the globe (a bottom sheet on a phone): whatever the visitor opened, said in plain words
// first, with "How it works" and "How sure" one tap deeper. Focus moves to its heading when it opens, so a keyboard
// or screen-reader visitor lands on what they asked for.

import { useEffect, useId, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { Icon } from "./Icon";

type CardProps = {
  /** Changes whenever the card shows something else: focus moves to the heading again. */
  cardKey: string;
  /** What kind of thing this is ("Worth a look", "Wildfire · NASA EONET"), said under the title. */
  kicker: string;
  title: string;
  sub?: ReactNode;
  onBack: (() => void) | null;
  onClose: () => void;
  children: ReactNode;
  /** When this turns true, a phone's sheet drops to its smallest step, so what the camera follows (always at the
   * canvas's middle) is not under it. The visitor can raise it again. */
  peek?: boolean;
};

type Snap = "peek" | "half" | "full";
const SNAPS: Snap[] = ["peek", "half", "full"];
const SWIPE_PX = 40;
const SNAP_LABEL: Record<Snap, string> = { peek: "Show more of the card", half: "Show the whole card", full: "Show less of the card" };

/** On a phone the card is a bottom sheet: its handle cycles peek → half → full, or follows a swipe up or down. */
function SheetHandle({ snap, onSnap }: { snap: Snap; onSnap: (s: Snap) => void }) {
  const startY = useRef<number | null>(null);
  const swiped = useRef(false);
  const step = (dir: 1 | -1) => onSnap(SNAPS[Math.min(SNAPS.length - 1, Math.max(0, SNAPS.indexOf(snap) + dir))]);
  const down = (e: PointerEvent) => { startY.current = e.clientY; swiped.current = false; };
  const cancel = () => { startY.current = null; };
  const up = (e: PointerEvent) => {
    if (startY.current === null) return;
    const dy = e.clientY - startY.current;
    startY.current = null;
    swiped.current = Math.abs(dy) >= SWIPE_PX;
    if (swiped.current) step(dy < 0 ? 1 : -1);
  };
  // A swipe also ends in a click on the handle: it has already moved the sheet.
  const cycle = () => {
    if (swiped.current) { swiped.current = false; return; }
    onSnap(SNAPS[(SNAPS.indexOf(snap) + 1) % SNAPS.length]);
  };
  return <button type="button" className="sheet-handle" aria-label={SNAP_LABEL[snap]} onPointerDown={down} onPointerUp={up} onPointerCancel={cancel} onClick={cycle} />;
}

export function Card({ cardKey, kicker, title, sub, onBack, onClose, children, peek = false }: CardProps) {
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [snap, setSnap] = useState<Snap>("half");
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [cardKey]);
  useEffect(() => { if (peek) setSnap("peek"); }, [peek]);
  return (
    <aside className="card" aria-labelledby={headingId} data-card={cardKey} data-snap={snap}>
      <SheetHandle snap={snap} onSnap={setSnap} />
      <header className="card-head">
        {onBack && (
          <button type="button" className="tile-button icon-only" onClick={onBack} aria-label="Back">
            <Icon name="back" size={18} />
          </button>
        )}
        <div className="card-titles">
          <h2 id={headingId} ref={heading} tabIndex={-1} className="card-title">{title}</h2>
          <p className="card-kind">{kicker}</p>
          {sub && <p className="card-sub">{sub}</p>}
        </div>
        <button type="button" className="tile-button icon-only" onClick={onClose} aria-label="Close the card">
          <Icon name="close" size={18} />
        </button>
      </header>
      <div className="card-body">{children}</div>
    </aside>
  );
}

/** A section one tap deeper: closed by default, so the plain words come first. */
export function Deeper({ title, children, open = false }: { title: string; children: ReactNode; open?: boolean }) {
  return (
    <details className="deeper" open={open}>
      <summary>{title}</summary>
      <div className="deeper-body">{children}</div>
    </details>
  );
}
