// A direction in words for a list: the sixteen points of the compass.

const POINTS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"] as const;

const WORDS: Record<string, string> = { N: "north", E: "east", S: "south", W: "west" };

/** The point in words, as a screen reader should say it: "north-north-east", not "N N E". */
export function compassWords(azDeg: number): string {
  const p = compassPoint(azDeg);
  const parts = p.length === 3 ? [p[0], p.slice(1)] : [p];
  return parts.map((part) => [...part].map((c) => WORDS[c]).join("-")).join("-");
}

export function compassPoint(azDeg: number): (typeof POINTS)[number] {
  const a = ((azDeg % 360) + 360) % 360;
  return POINTS[Math.round(a / 22.5) % 16];
}
