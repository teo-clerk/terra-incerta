import { useState } from "react";
import { isAnyObject, useJson } from "../../lib/data";
import { groundSpeedKmS, predictedErrorKm } from "../../lib/maths";
import { Chart, INK, Readout, Slider } from "../Chart";

type Model = { e0_km: number; growth_km_per_day: number; quad_e0_km?: number; quad_c_km_per_day2?: number; max_measured_age_days?: number; age_limit_days?: number; age_limit_set_by?: string };
type Sample = { age_days: number; horizontal_km: number; along_km: number; cross_km: number };
type Stale = { measured: string; method: string; swath_km: number; epsilon: number; fleet_model: Model; satellites: Record<string, { model: Model; samples: Sample[] }> };

const isStale = (v: unknown): v is Stale => isAnyObject(v) && isAnyObject(v.satellites) && isAnyObject(v.fleet_model);

const COLOURS = ["#56B4E9", "#E69F00", "#CC79A7"];
const S1_ALTITUDE_KM = 693;

export function StaleOrbit() {
  const loaded = useJson("lab/stale_orbit.json", isStale);
  const [age, setAge] = useState(3);
  if (loaded.status !== "ready") {
    return <article className="toy"><h2>Stale orbit</h2><p className="muted">{loaded.status === "error" ? `Data unavailable: ${loaded.message}` : "Loading…"}</p></article>;
  }
  const d = loaded.data;
  const tol = d.epsilon * d.swath_km;
  const names = Object.keys(d.satellites);
  const measuredTo = Math.min(...names.map((n) => d.satellites[n].model.max_measured_age_days ?? Infinity));
  const worst = names.reduce((a, b) => (predictedErrorKm(d.satellites[a].model, age) >= predictedErrorKm(d.satellites[b].model, age) ? a : b));
  const err = predictedErrorKm(d.satellites[worst].model, age);
  const limit = Math.min(...names.map((n) => d.satellites[n].model.age_limit_days ?? Infinity));
  const withdrawn = age > limit;
  const beyondEvidence = age > measuredTo;
  const maxAge = 30;
  const seconds = err / groundSpeedKmS(S1_ALTITUDE_KM);
  // Across-track error, from the samples themselves: the largest seen at or below this age.
  const seen = names.flatMap((n) => d.satellites[n].samples.filter((s) => s.age_days <= age));
  const crossMax = seen.length ? Math.max(...seen.map((s) => Math.abs(s.cross_km))) : null;
  const yMax = Math.max(tol * 1.6, ...names.flatMap((n) => d.satellites[n].samples.map((s) => s.horizontal_km)));
  const fitTo = Number.isFinite(measuredTo) ? measuredTo : maxAge;
  const series = names.flatMap((n, i) => [
    { label: `${n} measured`, colour: COLOURS[i % 3], dots: true, points: d.satellites[n].samples.map((s) => [s.age_days, s.horizontal_km] as [number, number]) },
    { label: `${n} fit (to the oldest measurement)`, colour: COLOURS[i % 3], dashed: true, points: Array.from({ length: 61 }, (_, k) => [(k / 60) * fitTo, predictedErrorKm(d.satellites[n].model, (k / 60) * fitTo)] as [number, number]) },
  ]);
  const shift = Math.min(1, err / tol) * 60;
  const readouts: [string, string][] = beyondEvidence
    ? [["worst error now", "not measured"], ["timing", "not measured"], ["limit t*", `${limit.toFixed(1)} d`]]
    : [["worst error now", `${err.toFixed(1)} km`], ["that is", `${seconds.toFixed(1)} s early or late`], ["limit t*", `${limit.toFixed(1)} d`]];

  return (
    <article className="toy" aria-labelledby="stale-h">
      <h2 id="stale-h">Stale orbit <span className="src">doc 03 §4 · R3</span></h2>
      <p className="muted">
        A satellite's drawn position comes from orbital elements published at an epoch. The older they are, the
        further the drawing drifts from the truth. These curves are measured: SGP4 against ESA's precise
        Sentinel-1 orbits over three weeks.
      </p>
      <Slider label="Element age" value={age} min={0} max={maxAge} step={0.1} onChange={setAge} display={`${age.toFixed(1)} d`} />
      <Chart
        title="Horizontal SGP4 error against element age"
        series={series}
        x={{ domain: [0, maxAge], label: "element age (days)", ticks: [0, 7, 14, 21, 28] }}
        y={{ domain: [0, yMax], label: "error (km)", ticks: [0, Math.round(tol), Math.round(yMax)] }}
        markers={[
          { y: tol, label: `a tenth of the ${d.swath_km} km swath`, colour: INK.fails },
          { x: age, label: `${age.toFixed(1)} d`, colour: INK.now },
          { x: limit, label: "t*", colour: INK.fails },
        ]}
      />
      <svg viewBox="0 0 400 70" role="img" aria-label="Swath drawn from stale elements, offset along track from the true swath" style={{ width: "100%" }}>
        <rect x={150} y={10} width={100} height={50} fill="none" stroke="var(--flap-dim)" strokeDasharray="4 3" />
        <text x={150} y={8} style={{ fill: "var(--flap-dim)", fontSize: 10 }}>true swath</text>
        {!withdrawn && <rect x={150 + shift} y={10} width={100} height={50} fill="rgba(86,180,233,0.3)" stroke="#56B4E9" />}
        {withdrawn && <text x={200} y={40} textAnchor="middle" style={{ fill: "var(--cancel)", fontSize: 12 }}>footprint withdrawn</text>}
        <text x={10} y={40} style={{ fill: "var(--flap-faint)", fontSize: 10 }}>direction of flight →</text>
      </svg>
      <Readout items={readouts} />
      <p className={withdrawn ? "verdict bad" : err > tol / 2 ? "verdict warn" : "verdict"}>
        {withdrawn
          ? `At ${age.toFixed(1)} days the globe stops drawing the swath and says why: the drawing could be off by more than a tenth of its width, and no measurement this old exists to say otherwise.`
          : `The error is almost all along-track: the satellite is on the right path, ${seconds.toFixed(1)} s early or late.${crossMax === null ? "" : ` Across-track, no measured sample up to this age is off by more than ${crossMax.toFixed(1)} km.`}`}
      </p>
      <p className="small faint">
        t* is the sooner of the linear and quadratic fits reaching the tolerance, and never later than the oldest age
        actually measured ({d.satellites[names[0]].model.age_limit_set_by}). Measured {d.measured?.slice(0, 10)}. Method: {d.method}.
      </p>
    </article>
  );
}
