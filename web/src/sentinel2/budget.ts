// How much one picture may download and keep inflated, by device: a phone on a data plan should not pay for a
// desktop's 10 m view. Save-Data (the browser's "lite mode") wins over everything.

export interface Budget {
  /** Bytes of imagery the broker may read for one place. */
  bytes: number;
  /** Bytes of inflated file tiles the workers may keep between them. */
  decoded: number;
}

export interface DeviceHints {
  saveData: boolean;
  coarsePointer: boolean;
  deviceMemoryGb: number | null;
}

const MB = 1024 * 1024;

export function budgetFor(d: DeviceHints): Budget {
  const bytes = d.saveData ? 8 * MB : d.coarsePointer ? 15 * MB : 40 * MB;
  const decoded = d.deviceMemoryGb !== null && d.deviceMemoryGb <= 4 ? 32 * MB : 96 * MB;
  return { bytes, decoded };
}

/** Places' worth of bytes one visit may read, so exploring is free and a runaway is not. */
export const VISIT_PLACES = 4;
/** Less than this left, a place is not started: its search and cloud masks alone take about a megabyte. */
export const MIN_PLACE_BYTES = 2 * MB;

/** What a visit has read across its places, and what the next place may read. Kept for the page's life. */
export class VisitAllowance {
  private spent = 0;

  /** The next place's budget: its own, or what the visit has left; 0 when that is too little to start. */
  next(perPlace: number): number {
    const left = VISIT_PLACES * perPlace - this.spent;
    return left < MIN_PLACE_BYTES ? 0 : Math.min(perPlace, left);
  }

  spend(bytes: number): void { this.spent += bytes; }

  get read(): number { return this.spent; }
}

/** The hints this browser gives, each absent on some (Safari has neither Save-Data nor device memory). */
export function deviceHints(): DeviceHints {
  const nav = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
  return {
    saveData: nav.connection?.saveData === true,
    coarsePointer: window.matchMedia("(pointer: coarse)").matches,
    deviceMemoryGb: typeof nav.deviceMemory === "number" ? nav.deviceMemory : null,
  };
}
