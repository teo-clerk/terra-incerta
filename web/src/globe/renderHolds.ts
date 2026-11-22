// When the globe draws (phase 2, stage 6). In Cesium's request-render mode the scene draws by itself when the camera
// moves, tiles load or the clock's time changes. Anything else that changes the picture (a hover, a tab's labels, a
// switch) wakes it for a short tail of frames: Cesium draws a label's new letters two frames after it first needs
// them, so one frame is not enough. An owner that changes the picture every frame (a styled look's grain) holds it
// awake. This file is the rule; renderGovernor.ts binds it to Cesium.
// Idea from God's Eye View: src/renderGovernor.js (holds kept by owner, and drawing on demand when none is held).

/** A wake keeps drawing for at least this long… */
export const TAIL_MS = 1000;
/** …and at least this many frames, whichever ends later (a software renderer can take seconds over a few frames). */
export const TAIL_FRAMES = 6;

export interface Wakefulness {
  readonly holds: ReadonlySet<string>;
  /** Draw until this time (ms, the page's clock)… */
  readonly until: number;
  /** …and for this many more frames. */
  readonly framesLeft: number;
}

export const ASLEEP: Wakefulness = { holds: new Set(), until: 0, framesLeft: 0 };

/** ``owner`` takes or lets go of its hold; holding twice is still one hold. */
export function held(state: Wakefulness, owner: string, on: boolean): Wakefulness {
  if (state.holds.has(owner) === on) return state;
  const holds = new Set(state.holds);
  if (on) holds.add(owner);
  else holds.delete(owner);
  return { ...state, holds };
}

/** Woken at ``now``: draw for the tail, extending (never shortening) one already running. */
export function woken(state: Wakefulness, now: number, ms = TAIL_MS, frames = TAIL_FRAMES): Wakefulness {
  return { ...state, until: Math.max(state.until, now + ms), framesLeft: Math.max(state.framesLeft, frames) };
}

/** A frame was drawn. */
export function drew(state: Wakefulness): Wakefulness {
  return state.framesLeft > 0 ? { ...state, framesLeft: state.framesLeft - 1 } : state;
}

export function wantsFrame(state: Wakefulness, now: number): boolean {
  return state.holds.size > 0 || now < state.until || state.framesLeft > 0;
}
