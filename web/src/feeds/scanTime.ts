// The adsb.lol scan's own time, as both air files carry it (`records.scan.from`), against the file's "true at": the
// job writes them equal (src/eoatlas/feeds/adsblol.py), and the publish check refuses them an hour apart.

/** A scan's time and its file's "true at" agree within this. */
export const MAX_SCAN_SKEW_MS = 3_600_000;

/** The scan's time in milliseconds, or null when it is not of the file's own time. */
export function scanOfItsFile(scanFrom: string, trueAt: Date): number | null {
  const scanMs = Date.parse(scanFrom);
  return Number.isFinite(scanMs) && Math.abs(scanMs - trueAt.getTime()) <= MAX_SCAN_SKEW_MS ? scanMs : null;
}
