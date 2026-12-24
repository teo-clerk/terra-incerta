// The day's dial: a knob in a ring of 48 marks, one turn to the 24 hours, midnight at the top. Turn the knob and the
// time follows, through midnight into the next day; press the ring and the clock goes to that time of the same day. To
// the keyboard and a screen reader it is a slider over the day's minutes. The scrubber beside it covers the weeks.

import { memo, useRef, type KeyboardEvent, type PointerEvent } from "react";
import { formatDate, formatTime } from "../lib/format";
import { advance, dialAngle, keyStep, litTicks, minuteOfDay, pointerAngle, setMinute, turned, within, type Span, type Turn } from "./dayDial";

const TICKS = 48;
const SIZE = 148;
const CENTRE = SIZE / 2;
const RING_RADIUS = 69;
/** Inside this the pointer is on the knob; outside it, on the ring. Kept in step with .day-dial-knob's inset. */
const KNOB_RADIUS = 57;
/** Nearer the centre than this a small move would be a wild turn. */
const DEAD_RADIUS = 10;

const TICK_PLACES = Array.from({ length: TICKS }, (_, i) => {
  const a = (i / TICKS) * 2 * Math.PI;
  return { x: CENTRE + RING_RADIUS * Math.sin(a), y: CENTRE - RING_RADIUS * Math.cos(a), quarter: i % (TICKS / 4) === 0 };
});

const Ring = memo(function Ring({ lit }: { lit: number }) {
  return (
    <svg className="day-dial-ring" viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
      {TICK_PLACES.map((t, i) => <circle key={i} className={i < lit ? "lit" : undefined} cx={t.x} cy={t.y} r={t.quarter ? 2.4 : 1.3} />)}
    </svg>
  );
});

type Props = { at: Date; window: Span | null; noteId: string | null; onScrub: (d: Date) => void };

export function DayDial({ at, window: span, noteId, onScrub }: Props) {
  /** The drag, and the one pointer that holds it: a second finger is not a second drag. */
  const drag = useRef<{ turn: Turn; pointer: number } | null>(null);
  const place = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const scale = SIZE / box.width;
    const dx = (e.clientX - box.left) * scale - CENTRE, dy = (e.clientY - box.top) * scale - CENTRE;
    const radius = Math.hypot(dx, dy);
    return { angle: radius < DEAD_RADIUS ? null : pointerAngle(dx, dy), onRing: radius > KNOB_RADIUS };
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !e.isPrimary) return;
    const { angle, onRing } = place(e);
    const from = onRing && angle !== null ? within(setMinute(at, angle), span) : at;
    drag.current = { turn: { from, degrees: 0, last: angle }, pointer: e.pointerId };
    e.currentTarget.setPointerCapture(e.pointerId);
    if (from !== at) onScrub(from);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointer !== e.pointerId) return;
    // The main button let go while another is held sends a move, not a release.
    if ((e.buttons & 1) === 0) { drag.current = null; return; }
    const before = drag.current.turn;
    const turn = advance(before, place(e).angle, span);
    drag.current = { ...drag.current, turn };
    if (turn.degrees !== before.degrees) onScrub(within(turned(turn.from, turn.degrees), span));
  };
  const endTurn = (e: PointerEvent<HTMLDivElement>) => { if (drag.current?.pointer === e.pointerId) drag.current = null; };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const next = keyStep(e.key, at);
    if (!next) return;
    // Handled here, so the page neither scrolls nor steps the clock a day as well.
    e.preventDefault();
    onScrub(within(next, span));
  };

  return (
    <div className="day-dial" role="slider" tabIndex={0} aria-label="Time of day" title="Turn to set the time: one turn is 24 hours"
      aria-valuemin={0} aria-valuemax={1439} aria-valuenow={minuteOfDay(at)} aria-valuetext={`${formatTime(at)} UTC, ${formatDate(at)}`}
      aria-describedby={noteId ?? undefined} onKeyDown={onKeyDown}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endTurn} onPointerCancel={endTurn} onLostPointerCapture={endTurn}>
      <Ring lit={litTicks(at, TICKS)} />
      <div className="day-dial-knob" aria-hidden="true">
        <span className="day-dial-hand" style={{ transform: `rotate(${dialAngle(at)}deg)` }} />
        <span className="clock-big">{formatTime(at)}</span>
        <span className="day-dial-zone">UTC</span>
      </div>
    </div>
  );
}
