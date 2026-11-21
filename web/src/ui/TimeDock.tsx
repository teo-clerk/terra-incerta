// The clock row: play, speed, a scrubber that shows where the orbit data runs out, and the clock itself.

import { formatCountdown, formatDate, formatTime } from "../lib/format";
import { Icon } from "./Icon";

export const SPEEDS = [1, 60, 600, 3600] as const;
const LIVE_WITHIN_MS = 120_000;

type Props = {
  at: Date;
  window: { start: Date; stop: Date } | null;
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
};

/** "Live", "2 h 14 min from now" or "3 d 2 h ago": where the clock stands against the real time. */
function relation(at: Date, now: Date): { live: boolean; text: string } {
  const d = at.getTime() - now.getTime();
  if (Math.abs(d) < LIVE_WITHIN_MS) return { live: true, text: "Live" };
  return { live: false, text: d > 0 ? `${formatCountdown(now, at)} from now` : `${formatCountdown(at, now)} ago` };
}

type ScrubProps = { window: { start: Date; stop: Date }; at: Date; withdrawAt: Date | null; withdrawBefore: Date | null; onScrub: (d: Date) => void };

function Scrubber({ window: w, at, withdrawAt, withdrawBefore, onScrub }: ScrubProps) {
  const span = w.stop.getTime() - w.start.getTime();
  const pct = (d: Date) => Math.min(100, Math.max(0, ((d.getTime() - w.start.getTime()) / span) * 100));
  const cut = withdrawAt ? pct(withdrawAt) : 100;
  const cutStart = withdrawBefore ? pct(withdrawBefore) : 0;
  return (
    <div className="scrubber" style={{ ["--cut" as string]: `${cut}%`, ["--cut-start" as string]: `${cutStart}%` }}>
      <label htmlFor="time-scrub" className="visually-hidden">Clock time</label>
      <input id="time-scrub" type="range" min={w.start.getTime()} max={w.stop.getTime()} step={60_000}
        value={Math.min(w.stop.getTime(), Math.max(w.start.getTime(), at.getTime()))}
        aria-valuetext={`${at.toISOString().slice(0, 16).replace("T", " ")} UTC`}
        onChange={(e) => onScrub(new Date(Number(e.target.value)))} />
      {cutStart > 0 && <span className="scrub-limit start" aria-hidden="true">Before orbit data</span>}
      {withdrawAt && <span className="scrub-limit" aria-hidden="true">Orbit data too old</span>}
    </div>
  );
}

export function TimeDock({ at, window: w, withdrawAt, withdrawBefore, speed, playing, onPlay, onSpeed, onNow, onScrub, onStepDay }: Props) {
  const rel = relation(at, new Date());
  return (
    <div className="dock" role="group" aria-label="Clock">
      <button type="button" className="tile-button icon-only" onClick={() => onPlay(!playing)} aria-label={playing ? "Pause the clock" : "Run the clock"}>
        <Icon name={playing ? "pause" : "play"} size={18} />
      </button>
      <div className="speeds" role="group" aria-label="Clock speed">
        {SPEEDS.map((m) => (
          <button key={m} type="button" className="tile-button" aria-pressed={speed === m} onClick={() => onSpeed(m)}>×{m}</button>
        ))}
      </div>
      <button type="button" className="tile-button now-button" onClick={onNow} aria-label="Back to now"><Icon name="now" size={16} /> <span className="now-word">Now</span></button>
      <div className="day-steps" role="group" aria-label="Step a day">
        <button type="button" className="tile-button icon-only" onClick={() => onStepDay(-1)} aria-label="Back one day" aria-keyshortcuts="PageDown" title="Back one day (Page Down)">
          <Icon name="back" size={16} />
        </button>
        <button type="button" className="tile-button icon-only" onClick={() => onStepDay(1)} aria-label="Forward one day" aria-keyshortcuts="PageUp" title="Forward one day (Page Up)">
          <Icon name="arrow" size={16} />
        </button>
      </div>
      {w && <Scrubber window={w} at={at} withdrawAt={withdrawAt} withdrawBefore={withdrawBefore} onScrub={onScrub} />}
      {/* Says the clock's day when it changes (a day step, a drag, or the clock running past midnight). */}
      <span className="visually-hidden" aria-live="polite">{`Clock date ${formatDate(at)}`}</span>
      <div className="clock" aria-live="off">
        <span className="clock-time">{formatTime(at)}</span>
        <span className="clock-side">
          <span className="clock-date">{formatDate(at)}<span className="clock-utc"> · UTC</span></span>
          <span className={rel.live ? "clock-rel live" : "clock-rel"}>{rel.text}</span>
        </span>
      </div>
    </div>
  );
}
