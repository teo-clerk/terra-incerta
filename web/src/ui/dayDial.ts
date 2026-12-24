// The arithmetic of the day's dial (DayDial.tsx): one turn is 24 hours, midnight at the top, in UTC like the clock.

export interface Span { start: Date; stop: Date }

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const DAY_MINUTES = 1440;
/** A drag rests on whole steps of this; the keyboard reaches every minute. */
const DRAG_STEP_MS = 5 * MINUTE_MS;
const MS_PER_DEGREE = DAY_MS / 360;

const dayStart = (d: Date): number => Math.floor(d.getTime() / DAY_MS) * DAY_MS;

/** Whole minutes since midnight UTC: 0 to 1439. */
export const minuteOfDay = (d: Date): number => Math.floor((d.getTime() - dayStart(d)) / MINUTE_MS);

/** Where the time stands on the dial, in degrees clockwise from midnight at the top. */
export const dialAngle = (d: Date): number => (minuteOfDay(d) / DAY_MINUTES) * 360;

/** The angle of a point `dx` right of and `dy` below the dial's centre, in degrees clockwise from the top. */
export const pointerAngle = (dx: number, dy: number): number => (Math.atan2(dx, -dy) * (180 / Math.PI) + 360) % 360;

/** The turn from one angle to another the short way round: -180 to 180. */
export const turnBy = (from: number, to: number): number => ((to - from + 540) % 360) - 180;

/** A drag in progress: the time it started from, how far it has turned, and the pointer's last angle (null at the
 * centre, where it has none). */
export interface Turn { readonly from: Date; readonly degrees: number; readonly last: number | null }

/** The drag after the pointer moved to an angle. Coming out of the centre only takes a new hold: the angle there may be
 * the far side of the knob. The turn stops at the span's ends, so turning back answers at once. */
export function advance(turn: Turn, angle: number | null, span: Span | null): Turn {
  if (angle === null || turn.last === null) return { ...turn, last: angle };
  const degrees = turn.degrees + turnBy(turn.last, angle);
  if (!span) return { ...turn, degrees, last: angle };
  const back = Math.min(0, (span.start.getTime() - turn.from.getTime()) / MS_PER_DEGREE);
  const ahead = Math.max(0, (span.stop.getTime() - turn.from.getTime()) / MS_PER_DEGREE);
  return { ...turn, degrees: Math.min(ahead, Math.max(back, degrees)), last: angle };
}

/** The time after turning the knob this far from `from`; a turn through midnight changes the day. */
export function turned(from: Date, degrees: number): Date {
  return new Date(Math.round((from.getTime() + degrees * MS_PER_DEGREE) / DRAG_STEP_MS) * DRAG_STEP_MS);
}

/** The time at an angle of the ring, in the same day as `at`. */
export function setMinute(at: Date, degrees: number): Date {
  const inDay = Math.min(DAY_MS - DRAG_STEP_MS, Math.round((degrees * MS_PER_DEGREE) / DRAG_STEP_MS) * DRAG_STEP_MS);
  return new Date(dayStart(at) + inDay);
}

/** A time kept inside the span the clock can show. */
export function within(d: Date, span: Span | null): Date {
  if (!span) return d;
  return new Date(Math.min(span.stop.getTime(), Math.max(span.start.getTime(), d.getTime())));
}

const KEY_MINUTES: Readonly<Record<string, number>> = {
  ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 60, PageDown: -60,
};

/** Where a key takes the time: a minute, an hour (Page Up and Down), or the day's ends; null for any other key. */
export function keyStep(key: string, at: Date): Date | null {
  if (key === "Home") return new Date(dayStart(at));
  if (key === "End") return new Date(dayStart(at) + DAY_MS - MINUTE_MS);
  const minutes = KEY_MINUTES[key];
  return minutes === undefined ? null : new Date(at.getTime() + minutes * MINUTE_MS);
}

/** How many of the ring's marks are lit: every one up to the time, midnight's own always. */
export const litTicks = (at: Date, count: number): number => Math.floor((minuteOfDay(at) / DAY_MINUTES) * count) + 1;
