// Several markers under one click (Sentinel-6A and 6B fly 30 seconds apart, aftershocks pile up): ask which one,
// right where it happened.

import { useEffect, useRef } from "react";
import type { ScreenPoint } from "./picking";

type Props = { hits: ScreenPoint[]; x: number; y: number; onChoose: (hit: ScreenPoint) => void; onClose: () => void };

export function Chooser({ hits, x, y, onChoose, onClose }: Props) {
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => { first.current?.focus(); }, []);
  const heading = hits.every((h) => h.kind === "satellite") ? "Several satellites here" : "Several things here";
  return (
    <div className="chooser" role="dialog" aria-label={heading} style={{ left: x, top: y }}>
      <p className="chooser-h">{heading}</p>
      <ul>
        {hits.map((h, i) => (
          <li key={h.id}>
            <button ref={i === 0 ? first : undefined} type="button" className="chooser-item" onClick={() => onChoose(h)}>{h.label}</button>
          </li>
        ))}
      </ul>
      <button type="button" className="link-button" onClick={onClose}>Cancel</button>
    </div>
  );
}
