// A small SVG line/scatter chart: enough axes to read a number off, labelled for screen readers.
// Values outside the domain are clipped away, never pinned to the edge where they would read as in range.

import { useId } from "react";
import { groove } from "../ui/groove";

/** The Lab's chart inks, from the page's tokens (styles/tokens.css): the data in the primary label colour; the value the
 * slider is on in the accent blue, because it is the selection; the line below or beyond which a method stops working in
 * the failure red; secondary marks (histogram bars, guides) in the quietest label. Two-series charts use their own data
 * colours. */
export const INK = { data: "var(--label)", now: "var(--accent-text)", fails: "var(--bad)", quiet: "var(--label-3)" } as const;

export type Series = { label: string; colour: string; points: [number, number][]; dashed?: boolean; dots?: boolean };
export type Marker = { x?: number; y?: number; label: string; colour: string };

type Props = {
  title: string;
  series: Series[];
  x: { domain: [number, number]; label: string; log?: boolean; ticks?: number[]; format?: (v: number) => string };
  y: { domain: [number, number]; label: string; ticks?: number[]; format?: (v: number) => string };
  markers?: Marker[];
  bars?: { x0: number; x1: number; y: number }[];
  height?: number;
};

const W = 560;
const PAD = { l: 52, r: 14, t: 12, b: 40 };

export function Chart({ title, series, x, y, markers = [], bars = [], height = 240 }: Props) {
  const innerW = W - PAD.l - PAD.r;
  const innerH = height - PAD.t - PAD.b;
  const clipId = useId();
  const tx = (v: number) => {
    const [a, b] = x.log ? [Math.log10(x.domain[0]), Math.log10(x.domain[1])] : x.domain;
    return PAD.l + (((x.log ? Math.log10(v) : v) - a) / (b - a)) * innerW;
  };
  const ty = (v: number) => PAD.t + (1 - (v - y.domain[0]) / (y.domain[1] - y.domain[0])) * innerH;
  const inX = (v: number) => v >= x.domain[0] && v <= x.domain[1];
  const inY = (v: number) => v >= y.domain[0] && v <= y.domain[1];
  const xt = x.ticks ?? [x.domain[0], (x.domain[0] + x.domain[1]) / 2, x.domain[1]];
  const yt = y.ticks ?? [y.domain[0], (y.domain[0] + y.domain[1]) / 2, y.domain[1]];
  const fx = x.format ?? ((v: number) => String(+v.toFixed(2)));
  const fy = y.format ?? ((v: number) => String(+v.toFixed(2)));
  const summary = series.map((s) => s.label).join(", ");
  const marked = markers.map((m) => m.label).filter(Boolean).join("; ");
  const xMarkers = markers.filter((m) => m.y === undefined && m.x !== undefined && inX(m.x));
  const yMarkers = markers.filter((m) => m.y !== undefined && inY(m.y));
  /** A vertical marker's label: one row lower for each marker before it, and to the left of its line near the right
   * edge so it is not cut off. */
  const xLabel = (m: Marker, i: number) => {
    const at = tx(m.x as number);
    const flip = at > PAD.l + innerW * 0.6;
    return { x: flip ? at - 4 : at + 4, y: PAD.t + 12 + i * 14, anchor: flip ? "end" : "start" } as const;
  };

  return (
    <figure className="chart-figure">
    <svg className="chart" viewBox={`0 0 ${W} ${height}`} role="img" aria-label={`${title}. Series: ${summary}.${marked ? ` Marked: ${marked}.` : ""}`}>
      <title>{title}</title>
      <defs>
        <clipPath id={clipId}><rect x={PAD.l} y={PAD.t} width={innerW} height={innerH} /></clipPath>
      </defs>
      {yt.map((v) => (
        <g key={`y${v}`}>
          <line className="grid" x1={PAD.l} x2={W - PAD.r} y1={ty(v)} y2={ty(v)} />
          <text x={PAD.l - 6} y={ty(v) + 4} textAnchor="end">{fy(v)}</text>
        </g>
      ))}
      {xt.map((v) => (
        <text key={`x${v}`} x={tx(v)} y={height - PAD.b + 16} textAnchor="middle">{fx(v)}</text>
      ))}
      <line className="axis" x1={PAD.l} x2={W - PAD.r} y1={PAD.t + innerH} y2={PAD.t + innerH} />
      <line className="axis" x1={PAD.l} x2={PAD.l} y1={PAD.t} y2={PAD.t + innerH} />
      <text x={PAD.l + innerW / 2} y={height - 6} textAnchor="middle">{x.label}</text>
      <text x={12} y={PAD.t + innerH / 2} textAnchor="middle" transform={`rotate(-90 12 ${PAD.t + innerH / 2})`}>{y.label}</text>
      <g clipPath={`url(#${clipId})`}>
      {bars.map((b, i) => (
        <rect key={i} x={tx(b.x0)} width={Math.max(0.5, tx(b.x1) - tx(b.x0) - 0.5)} y={ty(b.y)} height={ty(y.domain[0]) - ty(b.y)} fill={INK.quiet} />
      ))}
      {series.map((s) => s.dots ? (
        <g key={s.label} fill={s.colour}>
          {s.points.map(([a, b], i) => <circle key={i} cx={tx(a)} cy={ty(b)} r={2.2} opacity={0.75} />)}
        </g>
      ) : (
        <polyline key={s.label} fill="none" stroke={s.colour} strokeWidth={2} strokeDasharray={s.dashed ? "5 4" : undefined}
          points={s.points.map(([a, b]) => `${tx(a)},${ty(b)}`).join(" ")} />
      ))}
      </g>
      {yMarkers.map((m) => (
        <g key={m.label}>
          <line x1={PAD.l} x2={W - PAD.r} y1={ty(m.y as number)} y2={ty(m.y as number)} stroke={m.colour} strokeDasharray="3 3" />
          <text x={W - PAD.r - 4} y={ty(m.y as number) - 5} textAnchor="end" style={{ fill: m.colour }}>{m.label}</text>
        </g>
      ))}
      {xMarkers.map((m, i) => {
        const label = xLabel(m, i);
        return (
          <g key={`${m.label}-${i}`}>
            <line x1={tx(m.x as number)} x2={tx(m.x as number)} y1={PAD.t} y2={PAD.t + innerH} stroke={m.colour} strokeDasharray="3 3" />
            {m.label && <text x={label.x} y={label.y} textAnchor={label.anchor} style={{ fill: m.colour }}>{m.label}</text>}
          </g>
        );
      })}
    </svg>
    {/* The key sits under the plot, where it cannot cover the data or a marker's label. */}
    <ul className="chart-legend" aria-hidden="true">
      {series.map((s) => (
        <li key={s.label}>
          <span className={s.dots ? "legend-mark dots" : "legend-mark"} style={{ borderTopColor: s.colour, borderTopStyle: s.dashed ? "dashed" : "solid", background: s.dots ? s.colour : undefined }} />
          {s.label}
        </li>
      ))}
    </ul>
    </figure>
  );
}

export function Slider({ label, value, min, max, step, onChange, display }: {
  label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; display: string;
}) {
  const id = `s-${label.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <div className="control">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="range" min={min} max={max} step={step} value={value} style={groove(value, min, max)} onChange={(e) => onChange(Number(e.target.value))} />
      <output htmlFor={id}>{display}</output>
    </div>
  );
}

export function Readout({ items }: { items: [string, string][] }) {
  return (
    <dl className="readout">
      {items.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}
