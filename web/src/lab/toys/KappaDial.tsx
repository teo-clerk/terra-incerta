import { useState } from "react";
import { abstentionThreshold } from "../../lib/maths";
import { Readout, Slider } from "../Chart";

/** Illustrative calibrated probabilities: placeholders for the dial, not measurements of any place. */
const ANSWERS: { claim: string; p: number }[] = [
  { claim: "A solar farm is in this cell", p: 0.99 },
  { claim: "Greenhouses within 2 km", p: 0.96 },
  { claim: "A quarry is in this cell", p: 0.91 },
  { claim: "This cell burnt since last year", p: 0.83 },
  { claim: "Vineyard", p: 0.71 },
  { claim: "Suitable for the wetland heron", p: 0.66 },
  { claim: "Ground sinking faster than 1 cm a year", p: 0.61 },
  { claim: "Orchard", p: 0.55 },
  { claim: "An airport is in this cell", p: 0.44 },
  { claim: "Golf course", p: 0.38 },
];

export function KappaDial() {
  const [logK, setLogK] = useState(Math.log10(5));
  const kappa = 10 ** logK;
  const pStar = abstentionThreshold(kappa);
  const shown = ANSWERS.filter((a) => a.p > pStar).length;

  return (
    <article className="toy" aria-labelledby="kappa-h">
      <h2 id="kappa-h">The κ dial <span className="src">doc 00 §6</span></h2>
      <p className="muted">
        A wrong answer costs κ; saying "not enough evidence" costs 1. Answering is worth it only when the chance of
        being wrong, 1 − p, times κ is below 1: show an answer only if p &gt; 1 − 1/κ.
      </p>
      <Slider label="Wrong is κ× worse" value={logK} min={0.1} max={1.7} step={0.01} onChange={setLogK} display={`κ = ${kappa.toFixed(1)}`} />
      <Readout items={[["threshold p*", pStar.toFixed(3)], ["answers shown", `${shown} of ${ANSWERS.length}`], ["held back", `${ANSWERS.length - shown}`]]} />
      <ul className="answers" aria-live="polite">
        {ANSWERS.map((a) => {
          const held = a.p <= pStar;
          return (
            <li key={a.claim} className={held ? "held" : undefined}>
              <span>{held ? "Not enough evidence here" : a.claim}</span>
              <span className="mono small">p = {a.p.toFixed(2)}</span>
            </li>
          );
        })}
      </ul>
      <p className="small faint">
        The probabilities are illustrative. On the real map they come from each estimator's reliability curve,
        measured on held-out places; κ itself is the author's stated choice, defended in writing.
      </p>
    </article>
  );
}
