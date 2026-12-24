// The clock: a pill with play or pause and the time. The time opens a popover with the rest: the dial that turns through
// the day, back to now, a day at a time, the speed, and the scrubber that shows how far the orbit data reaches. Play and pause, and the line that
// announces the clock's day, stay in the pill, so they work and speak with the popover closed.

import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { formatDate } from "../lib/format";
import { outOfRange, pillWords, relation, shortDate } from "./clockWords";
import { DayDial } from "./DayDial";
import type { Span } from "./dayDial";
import { Icon } from "./Icon";

export const SPEEDS = [1, 60, 600, 3600] as const;

type Props = {
  at: Date;
  window: Span | null;
  withdrawAt: Date | null;
  withdrawBefore: Date | null;
  speed: number;
  playing: boolean;
  onPlay: (playing: boolean) => void;
  onSpeed: (m: number) => void;
  onNow: () => void;
  onScrub: (d: Date) => void;
  /** Moves the clock a whole day; the daily layers follow it. */
  onStepDay: (days: 1 | -1) => void;
  /** Which loaded families have nothing at this time, in a sentence (families/familySpans.ts), or null. */
  familyNote?: string | null;
};

type ScrubProps = { window: Span; at: Date; now: Date; withdrawAt: Date | null; withdrawBefore: Date | null; noteId: string | null; onScrub: (d: Date) => void };

/** The track is bright where the orbit data can place the satellites and dim where it cannot. */
function Scrubber({ window: w, at, now, withdrawAt, withdrawBefore, noteId, onScrub }: ScrubProps) {
  const span = w.stop.getTime() - w.start.getTime();
  const pct = (d: Date) => Math.min(100, Math.max(0, ((d.getTime() - w.start.getTime()) / span) * 100));
  const cut = withdrawAt ? pct(withdrawAt) : 100;
  const cutStart = withdrawBefore ? pct(withdrawBefore) : 0;
  return (
    <div className="scrubber" style={{ ["--cut" as string]: `${cut}%`, ["--cut-start" as string]: `${cutStart}%` }}>
      <label htmlFor="time-scrub" className="visually-hidden">Clock time</label>
      <input id="time-scrub" type="range" min={w.start.getTime()} max={w.stop.getTime()} step={60_000}
        value={Math.min(w.stop.getTime(), Math.max(w.start.getTime(), at.getTime()))}
        aria-valuetext={`${at.toISOString().slice(0, 16).replace("T", " ")} UTC`} aria-describedby={noteId ?? undefined}
        onChange={(e) => onScrub(new Date(Number(e.target.value)))} />
      <span className="scrub-ends" aria-hidden="true"><span>{shortDate(w.start, now)}</span><span>{shortDate(w.stop, now)}</span></span>
    </div>
  );
}

type PopoverProps = Omit<Props, "playing" | "onPlay"> & { id: string; now: Date };

function ClockPopover({ id, at, now, window: w, withdrawAt, withdrawBefore, speed, onSpeed, onNow, onScrub, onStepDay, familyNote }: PopoverProps) {
  const rel = relation(at, now);
  const note = outOfRange(at, withdrawAt, withdrawBefore);
  const noteId = `${id}-note`;
  const familyId = `${id}-families`;
  // The scrubber's description names both notes, so a keyboard user scrubbing hears why the globe is empty there.
  const describedBy = [note ? noteId : null, familyNote ? familyId : null].filter(Boolean).join(" ") || null;
  return (
    // Focusable but not in the tab order: a press on its text keeps focus inside the clock, so Escape stays the popover's.
    <div id={id} className="clock-pop" role="group" aria-label="Clock controls" tabIndex={-1}>
      <div className="clock-now">
        <DayDial at={at} window={w} noteId={describedBy} onScrub={onScrub} />
        <div className="clock-side">
          <p className="clock-words">
            <span className="clock-date">{formatDate(at)}</span>
            <span className={rel.live ? "clock-rel live" : "clock-rel"}>{rel.text}</span>
          </p>
          <div className="day-steps" role="group" aria-label="Step a day">
            <button type="button" className="tile-button icon-only" onClick={() => onStepDay(-1)} aria-label="Back one day" title="Back one day (Page Down on the globe)">
              <Icon name="back" size={16} />
            </button>
            <span className="clock-label" aria-hidden="true">Day</span>
            <button type="button" className="tile-button icon-only" onClick={() => onStepDay(1)} aria-label="Forward one day" title="Forward one day (Page Up on the globe)">
              <Icon name="arrow" size={16} />
            </button>
          </div>
          <button type="button" className="tile-button" onClick={onNow} aria-label="Back to now"><Icon name="now" size={16} /> Now</button>
        </div>
      </div>
      <div className="clock-row">
        <span className="clock-label" aria-hidden="true">Speed</span>
        <div className="speeds" role="group" aria-label="Clock speed">
          {SPEEDS.map((m) => (
            <button key={m} type="button" className="tile-button" aria-pressed={speed === m} onClick={() => onSpeed(m)}>×{m}</button>
          ))}
        </div>
      </div>
      {w && <Scrubber window={w} at={at} now={now} withdrawAt={withdrawAt} withdrawBefore={withdrawBefore} noteId={describedBy} onScrub={onScrub} />}
      {note && <p id={noteId} className="clock-note">{note}</p>}
      {familyNote && <p id={familyId} className="clock-note">{familyNote}</p>}
    </div>
  );
}

export function Clock(props: Props) {
  const { at, playing, onPlay } = props;
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const id = useId();
  const now = new Date();
  const words = pillWords(at, now);

  // A press anywhere else closes the popover.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [open]);

  // Escape is the popover's first: it closes, focus goes back to the time, and the key is marked as handled so the
  // globe's own Escape (the drawer, then the card) waits for the next press.
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || !open) return;
    e.preventDefault();
    setOpen(false);
    toggle.current?.focus();
  };
  // Tabbing out of the clock closes it too, so an Escape pressed elsewhere is never the popover's.
  const onBlur = (e: FocusEvent) => {
    const next = e.relatedTarget as Node | null;
    if (open && next && !root.current?.contains(next)) setOpen(false);
  };

  return (
    <div ref={root} className={open ? "clock-dock open" : "clock-dock"} onKeyDown={onKeyDown} onBlur={onBlur}>
      <div className="clock-pill">
        <button type="button" className="tile-button icon-only clock-play" onClick={() => onPlay(!playing)} aria-label={playing ? "Pause the clock" : "Run the clock"}>
          <Icon name={playing ? "pause" : "play"} size={16} />
        </button>
        <button ref={toggle} type="button" className="tile-button clock-toggle" aria-label="Clock" aria-expanded={open}
          aria-controls={open ? id : undefined} onClick={() => setOpen((o) => !o)}>
          <span className="clock-time">{words.time}</span>
          {words.date && <span className="clock-date">{words.date}</span>}
          <span className={words.live ? "clock-rel live" : "clock-rel"}>{words.rel}</span>
          <Icon name="chevron" size={14} />
        </button>
      </div>
      {/* Says the clock's day when it changes (a day step, a drag, or the clock running past midnight). */}
      <span className="visually-hidden" aria-live="polite">{`Clock date ${formatDate(at)}`}</span>
      {open && <ClockPopover {...props} id={id} now={now} />}
    </div>
  );
}
