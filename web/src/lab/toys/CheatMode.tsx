import { useState } from "react";
import { isAnyObject, useJson } from "../../lib/data";
import { groove } from "../../ui/groove";
import { Chart, INK, Readout } from "../Chart";

type Cheat = { family: string; k: number; queries_per_class: number; radii_m: number[]; macro_p_at_k: number[]; per_class: Record<string, number[]>; note: string };

const isCheat = (v: unknown): v is Cheat => isAnyObject(v) && Array.isArray(v.radii_m) && Array.isArray(v.macro_p_at_k) && isAnyObject(v.per_class);

export function CheatMode() {
  const loaded = useJson("lab/cheat.json", isCheat);
  const [index, setIndex] = useState<number | null>(null);
  if (loaded.status !== "ready") {
    return <article className="toy"><h2>Cheat mode</h2><p className="muted">{loaded.status === "error" ? `Data unavailable: ${loaded.message}` : "Loading…"}</p></article>;
  }
  const c = loaded.data;
  const last = c.radii_m.length - 1;
  const i = index ?? last;
  const honest = c.macro_p_at_k[last];
  const now = c.macro_p_at_k[i];
  const cheating = c.radii_m[i] === 0;
  const pts: [number, number][] = c.radii_m.map((r, j) => [Math.max(r, 100), c.macro_p_at_k[j]]);

  return (
    <article className="toy" aria-labelledby="cheat-h">
      <h2 id="cheat-h">Cheat mode <span className="src">doc 06 §4 · Arena row 11</span></h2>
      <p className="muted">
        Find more places like this one, and score the top {c.k}. A cell's best matches are its neighbours: the same
        greenhouse complex, the same quarry. Unless candidates near the query are removed, the score counts the
        query's own object as a discovery.
      </p>
      <div className="control">
        <label htmlFor="cheat-r">Exclusion radius</label>
        <input id="cheat-r" type="range" min={0} max={last} step={1} value={i} style={groove(i, 0, last)} onChange={(e) => setIndex(Number(e.target.value))} />
        <output htmlFor="cheat-r">{c.radii_m[i] === 0 ? "off" : `${(c.radii_m[i] / 1000).toFixed(c.radii_m[i] < 1000 ? 2 : 1)} km`}</output>
      </div>
      <div>
        <button type="button" aria-pressed={cheating} onClick={() => setIndex(cheating ? last : 0)}>
          {cheating ? "Stop cheating" : "Cheat: switch the radius off"}
        </button>
      </div>
      <Chart
        title="Precision at k against exclusion radius"
        series={[{ label: `macro precision at ${c.k}`, colour: INK.data, points: pts }]}
        x={{ domain: [100, 13500], label: "exclusion radius (off shown at the left edge)", log: true, ticks: [100, 1000, 13500], format: (v) => (v === 100 ? "off" : `${v / 1000} km`) }}
        y={{ domain: [Math.min(...c.macro_p_at_k) - 0.05, Math.min(1, Math.max(...c.macro_p_at_k) + 0.03)], label: `P@${c.k}` }}
        markers={[{ x: Math.max(c.radii_m[i], 100), label: "", colour: INK.now }]}
        height={210}
      />
      <Readout items={[["P@k now", now.toFixed(3)], ["honest (block-size radius)", honest.toFixed(3)], ["inflation", `${((now - honest) * 100).toFixed(1)} points`]]} />
      <p className={cheating ? "verdict bad" : "verdict"}>
        {cheating
          ? `With the radius off, precision reads ${now.toFixed(3)}: ${((now - honest) * 100).toFixed(1)} points of it are the query finding itself. The Arena runs this on purpose (row 11) and must see it beat the honest row, or the leakage detector is broken.`
          : `At ${(c.radii_m[i] / 1000).toFixed(1)} km nothing within the radius of the query counts. The published radius equals the block size, where the correlogram reaches its null.`}
      </p>
      <p className="small faint">{c.note} Family: {c.family}, {c.queries_per_class} queries per class.</p>
    </article>
  );
}
