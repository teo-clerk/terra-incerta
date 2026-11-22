// The console mode's readouts in words: the view's centre, the camera's height and the clock.

const NUMBER = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });

/** "41.83° N  12.67° E": hemispheres rather than signs, two decimals (about a kilometre). */
export function latLonWords(lat: number, lon: number): string {
  const part = (v: number, plus: string, minus: string) => `${Math.abs(v).toFixed(2)}° ${v < 0 ? minus : plus}`;
  return `${part(lat, "N", "S")}  ${part(lon, "E", "W")}`;
}

/** Metres under a kilometre, tenths of a kilometre under a hundred, whole kilometres above. */
export function heightWords(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  if (km < 100) return `${km.toFixed(1)} km`;
  return `${NUMBER.format(Math.round(km))} km`;
}

/** "2026-11-22 03:55:12 UTC". */
export function utcWords(at: Date): string {
  return `${at.toISOString().slice(0, 19).replace("T", " ")} UTC`;
}
