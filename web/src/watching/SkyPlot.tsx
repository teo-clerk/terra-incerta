// The sky over a place as a navigation receiver draws it: the horizon as the outer circle, the zenith in the middle,
// north up and east to the right, each navigation satellite above the horizon as a mark whose shape says its
// constellation (Galileo's filled and in the accent, so it never rests on colour alone).

import type { Constellation, SkyPoint } from "./sky";

const SIZE = 200;
const C = SIZE / 2;
const R = C - 16;
const RINGS_DEG = [0, 30, 60];

function place(p: SkyPoint): { x: number; y: number } {
  const r = (R * (90 - p.elDeg)) / 90;
  const a = (p.azDeg * Math.PI) / 180;
  return { x: C + r * Math.sin(a), y: C - r * Math.cos(a) };
}

export function Mark({ c, x, y }: { c: Constellation; x: number; y: number }) {
  if (c === "Galileo") return <circle cx={x} cy={y} r={4.5} className="sky-mark galileo" />;
  if (c === "GPS") return <rect x={x - 3.5} y={y - 3.5} width={7} height={7} className="sky-mark" />;
  if (c === "GLONASS") return <path d={`M${x} ${y - 4.5} L${x + 4.5} ${y + 3.5} L${x - 4.5} ${y + 3.5} Z`} className="sky-mark" />;
  return <path d={`M${x} ${y - 4.5} L${x + 4.5} ${y} L${x} ${y + 4.5} L${x - 4.5} ${y} Z`} className="sky-mark" />;
}

export function SkyPlot({ points, label }: { points: readonly SkyPoint[]; label: string }) {
  return (
    <svg className="sky-plot" viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={label}>
      {RINGS_DEG.map((el) => <circle key={el} cx={C} cy={C} r={(R * (90 - el)) / 90} className="sky-ring" />)}
      <line x1={C} y1={C - R} x2={C} y2={C + R} className="sky-ring" />
      <line x1={C - R} y1={C} x2={C + R} y2={C} className="sky-ring" />
      <text x={C} y={10} className="sky-label">N</text>
      <text x={SIZE - 6} y={C + 4} className="sky-label">E</text>
      <text x={C} y={SIZE - 2} className="sky-label">S</text>
      <text x={6} y={C + 4} className="sky-label">W</text>
      {points.map((p) => { const { x, y } = place(p); return <Mark key={p.norad} c={p.constellation} x={x} y={y} />; })}
    </svg>
  );
}
