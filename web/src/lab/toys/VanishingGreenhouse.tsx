import { useState } from "react";
import { mixedCellCosine, nullMaxQuantile } from "../../lib/maths";
import { Chart, INK, Readout, Slider } from "../Chart";

const ITALY_100M = 3.02e7;
const DIM = 64;
const FLOOR = nullMaxQuantile(ITALY_100M, DIM);

/** The object fraction at which the mixed cell's cosine to a pure object equals the noise floor. */
function smallestVisible(c: number): number {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (mixedCellCosine(mid, c) < FLOOR) lo = mid;
    else hi = mid;
  }
  return hi;
}

export function VanishingGreenhouse() {
  const [f, setF] = useState(0.4);
  const [c, setC] = useState(0);
  const cos = mixedCellCosine(f, c);
  const visible = cos >= FLOOR;
  const fMin = smallestVisible(c);
  const curve: [number, number][] = Array.from({ length: 101 }, (_, i) => [i / 100, mixedCellCosine(Math.max(i / 100, 1e-4), c)]);
  const side = Math.sqrt(f) * 100;

  return (
    <article className="toy" aria-labelledby="green-h">
      <h2 id="green-h">The vanishing greenhouse <span className="src">doc 01 §6</span></h2>
      <p className="muted">
        One 100 m cell holds a greenhouse covering a fraction f of it; the rest is field. The cell gets one vector,
        a blend of both. Shrink the greenhouse and watch its signal sink below what noise can reach.
      </p>
      <div className="toy-split">
        <svg viewBox="0 0 100 100" role="img" aria-label={`A 100 m cell with a greenhouse ${side.toFixed(0)} m on a side`} style={{ width: 120, height: 120 }}>
          <rect x="0" y="0" width="100" height="100" fill="#3c5a2e" stroke="var(--separator)" />
          <rect x={(100 - side) / 2} y={(100 - side) / 2} width={side} height={side} fill={visible ? "#d9e7f2" : "#9aa7b3"} stroke="#fff" strokeWidth="0.6" />
        </svg>
        <div>
          <Slider label="Greenhouse share f" value={f} min={0.01} max={1} step={0.01} onChange={setF} display={`${Math.round(f * 100)} %`} />
          <Slider label="Field looks like greenhouse c" value={c} min={-0.2} max={0.6} step={0.01} onChange={setC} display={c.toFixed(2)} />
        </div>
      </div>
      <Chart
        title="Cosine between the mixed cell and a pure greenhouse"
        series={[{ label: "cos(mixed cell, greenhouse)", colour: INK.data, points: curve }]}
        x={{ domain: [0, 1], label: "greenhouse share of the cell, f", ticks: [0, 0.25, 0.5, 0.75, 1], format: (v) => `${v * 100}%` }}
        y={{ domain: [0, 1], label: "cosine", ticks: [0, 0.5, 1] }}
        markers={[{ y: FLOOR, label: `best noise match among 30 million cells: ${FLOOR.toFixed(2)}`, colour: INK.fails }, { x: f, label: `f = ${Math.round(f * 100)}%`, colour: INK.now }]}
      />
      <Readout items={[["cosine now", cos.toFixed(3)], ["noise floor", FLOOR.toFixed(3)], ["smallest visible f", `${(fMin * 100).toFixed(0)} %`]]} />
      <p className={visible ? "verdict" : "verdict bad"}>
        {visible
          ? `At ${Math.round(f * 100)} % the cell still beats the best pure-noise match: a search could find it.`
          : `At ${Math.round(f * 100)} % the greenhouse is gone: its cell matches a greenhouse no better than the best of 30 million random vectors does. Below ${(fMin * 100).toFixed(0)} % the map cannot show it, so it says so instead.`}
      </p>
    </article>
  );
}
