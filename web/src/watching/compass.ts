// A direction in words for a list: the sixteen points of the compass.

const POINTS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"] as const;

export function compassPoint(azDeg: number): (typeof POINTS)[number] {
  const a = ((azDeg % 360) + 360) % 360;
  return POINTS[Math.round(a / 22.5) % 16];
}
