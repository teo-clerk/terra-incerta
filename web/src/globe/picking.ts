// What a click lands on, decided in screen space rather than by reading back the GPU: the coverage paint covers the
// whole Earth and would win every GPU pick, and an 18 px marker is too small to hit exactly. Every marker the globe
// shows is projected to the window (with the Earth's occlusion) and the click is matched within a radius.

export type PickKind = "satellite" | "event" | "object" | "launch" | "perimeter" | "flood" | "fire" | "cyclone" | "ship" | "aircraft" | "camera";

/** A layer that answers for its own marks under the pointer (the catalogue, the phase 4 families), so a pointer move
 * never projects thousands of points. */
export interface Nearable {
  /** ``beneath``: a filled area under the pointer (a flood's), not a mark. */
  near: (x: number, y: number, radius: number) => (ScreenPoint & { d: number; beneath?: boolean })[];
}

/** An area under the pointer answers only where no mark does: a mark on top always wins. */
export function marksFirst<T extends { beneath?: boolean }>(hits: readonly T[]): T[] {
  const marks = hits.filter((h) => !h.beneath);
  return marks.length > 0 ? marks : [...hits];
}

export interface ScreenPoint {
  id: string;
  kind: PickKind;
  label: string;
  x: number;
  y: number;
}

/** A mouse pointer is precise; a fingertip covers about 9 mm. */
export const HIT_RADIUS_PX = { mouse: 12, touch: 22 } as const;

/** Every marker within ``radius`` of (x, y), nearest first. */
export function hitTest(points: readonly ScreenPoint[], x: number, y: number, radius: number): ScreenPoint[] {
  return points
    .map((p) => ({ p, d: Math.hypot(p.x - x, p.y - y) }))
    .filter(({ d }) => d <= radius)
    .sort((a, b) => a.d - b.d || a.p.label.localeCompare(b.p.label))
    .map(({ p }) => p);
}

/** Markers closer than ``px`` to each other, chained: drawn on top of each other, so they share one label. */
export function clusters<T extends { x: number; y: number }>(points: readonly T[], px: number): T[][] {
  const groups: T[][] = [];
  const seen = new Set<number>();
  points.forEach((_, start) => {
    if (seen.has(start)) return;
    const group: T[] = [];
    const queue = [start];
    seen.add(start);
    while (queue.length) {
      const i = queue.shift()!;
      group.push(points[i]);
      points.forEach((q, j) => {
        if (!seen.has(j) && Math.hypot(q.x - points[i].x, q.y - points[i].y) < px) {
          seen.add(j);
          queue.push(j);
        }
      });
    }
    groups.push(group);
  });
  return groups;
}

/** "SENTINEL-6A · 6B": the names of a tandem, the shared part said once (cut at the last separator in it). */
export function tandemLabel(names: readonly string[]): string {
  if (names.length < 2) return names[0] ?? "";
  let common = names[0];
  for (const n of names.slice(1)) {
    let i = 0;
    while (i < common.length && i < n.length && common[i] === n[i]) i++;
    common = common.slice(0, i);
  }
  const cut = Math.max(common.lastIndexOf("-"), common.lastIndexOf(" ")) + 1;
  if (cut < 3) return names.join(" · ");
  return [names[0], ...names.slice(1).map((n) => n.slice(cut))].join(" · ");
}
