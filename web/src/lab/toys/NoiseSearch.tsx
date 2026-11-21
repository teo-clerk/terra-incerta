import { useMemo, useState } from "react";
import { compact } from "../../lib/format";
import { leadingTermMax, nullMaxQuantile, nullSd } from "../../lib/maths";
import { Chart, INK, Readout, Slider } from "../Chart";
import { nullCosines } from "../random";

const DIMS = [16, 32, 64, 128, 256, 768, 1152] as const;
const SIM_CAP = 40_000;
const BINS = 48;

export function NoiseSearch() {
  const [logN, setLogN] = useState(7.48); // 3.02×10⁷: Italy at 100 m
  const [dimIndex, setDimIndex] = useState(2);
  const [seed, setSeed] = useState<number | null>(null);
  const n = Math.round(10 ** logN);
  const d = DIMS[dimIndex];
  const exact = nullMaxQuantile(n, d);
  const leading = leadingTermMax(n, d);

  const m = Math.min(n, SIM_CAP);
  const sim = useMemo(() => {
    if (seed === null) return null;
    const cos = nullCosines(m, d, seed);
    let max = -1;
    const counts = new Array<number>(BINS).fill(0);
    for (const c of cos) {
      if (c > max) max = c;
      counts[Math.min(BINS - 1, Math.max(0, Math.floor(((c + 1) / 2) * BINS)))] += 1;
    }
    return { m, max, counts, expected: nullMaxQuantile(m, d) };
  }, [seed, m, d]);
  // The x range follows the numbers it must show, so no marker is ever pinned to an edge.
  const xMax = Math.min(1, Math.ceil((Math.max(exact, sim?.max ?? 0) + 0.08) * 10) / 10);
  const xMin = Math.max(-1, -xMax);

  const peak = sim ? Math.max(...sim.counts) : 1;
  const bars = sim ? sim.counts.map((c, i) => ({ x0: -1 + (2 * i) / BINS, x1: -1 + (2 * (i + 1)) / BINS, y: c / peak })) : [];

  return (
    <article className="toy" aria-labelledby="noise-h">
      <h2 id="noise-h">Search with pure noise <span className="src">doc 01 §3–4</span></h2>
      <p className="muted">
        Search a map of {compact(n)} cells with a query that means nothing. The best match is never near zero: with
        enough cells, chance alone produces a score that looks like a find.
      </p>
      <Slider label="Cells searched (N)" value={logN} min={3} max={8.5} step={0.01} onChange={setLogN} display={compact(n)} />
      <Slider label="Dimensions (d)" value={dimIndex} min={0} max={DIMS.length - 1} step={1} onChange={setDimIndex} display={String(d)} />
      <Readout items={[
        ["noise sd 1/√d", nullSd(d).toFixed(3)],
        ["best noise match (exact median)", exact.toFixed(3)],
        ["leading-term law", leading.toFixed(3)],
      ]} />
      <div>
        <button type="button" className="primary" onClick={() => setSeed((s) => (s ?? 0) + 1)}>
          {seed === null ? "Search with noise" : "Search again"}
        </button>{" "}
        <span className="small faint">simulates up to {compact(SIM_CAP)} cells in your browser</span>
      </div>
      {sim && (
        <>
          <Chart
            title="Cosine of random vectors to a random query"
            series={[]}
            bars={bars}
            x={{ domain: [xMin, xMax], label: "cosine similarity", ticks: [xMin, 0, xMax].map((v) => Math.round(v * 10) / 10) }}
            y={{ domain: [0, 1], label: "share of cells", ticks: [0, 1], format: () => "" }}
            markers={[
              { x: sim.max, label: `best of ${compact(sim.m)}: ${sim.max.toFixed(3)}`, colour: INK.now },
              { x: exact, label: `expected best of ${compact(n)}`, colour: INK.fails },
            ]}
            height={200}
          />
          <p className="verdict warn">
            The best of {compact(sim.m)} noise vectors scored {sim.max.toFixed(3)} (the exact law expects about{" "}
            {sim.expected.toFixed(3)}). Every match on this site is shown against that line: a score below the best
            noise can reach is labelled noise, however high it looks.
          </p>
        </>
      )}
      <p className="small faint">
        The leading-term law σ₀√(2 ln N) in doc 01 overstates the maximum at this size; the exact Beta law is used
        (docs/ERRATA.md, E2).
      </p>
    </article>
  );
}
