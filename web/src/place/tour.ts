// The places worth a look as one tour: the first visit's welcome flies to its first stop, and each stop's card leads
// on to the next. The order opens with the most striking shapes and never puts two of a kind side by side.

import { sightById, type Sight } from "./sights";

export const TOUR: readonly string[] = [
  "richat", "palm-jumeirah", "nile-delta", "everest", "uyuni", "venice", "etna", "aral-sea", "mont-blanc", "campi-flegrei", "rondonia",
];

export interface Stop { number: number; of: number; next: Sight }

export const firstStop = (): Sight => sightById(TOUR[0])!;

/** Where a place stands in the tour and what comes after it (the last leads back to the first); null off the tour. */
export function stopOf(id: string): Stop | null {
  const i = TOUR.indexOf(id);
  const next = i < 0 ? undefined : sightById(TOUR[(i + 1) % TOUR.length]);
  return next ? { number: i + 1, of: TOUR.length, next } : null;
}
