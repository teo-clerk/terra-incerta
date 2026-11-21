import { useEffect, useRef, useState } from "react";
import { fringeMm, losFromVertical } from "../../lib/maths";
import { Readout, Slider } from "../Chart";

const SIZE = 160;

/** A cyclic hue for wrapped phase: each full colour cycle is one fringe, half a wavelength of motion. */
function phaseColour(phase: number): [number, number, number] {
  const h = ((phase % 1) + 1) % 1;
  const k = (n: number) => (n + h * 6) % 6;
  const f = (n: number) => 1 - Math.max(0, Math.min(k(n), 4 - k(n), 1));
  return [f(5) * 255, f(3) * 255, f(1) * 255].map((v) => 40 + v * 0.8) as [number, number, number];
}

export function FringeCounter() {
  const [subsidence, setSubsidence] = useState(60);
  const [incidence, setIncidence] = useState(39);
  const ref = useRef<HTMLCanvasElement>(null);
  const los = losFromVertical(subsidence, incidence);
  const fringes = los / fringeMm();

  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    const img = ctx.createImageData(SIZE, SIZE);
    const sigma = SIZE / 5;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const r2 = (x - SIZE / 2) ** 2 + (y - SIZE / 2) ** 2;
        const bowl = los * Math.exp(-r2 / (2 * sigma * sigma)); // mm along the line of sight
        img.data.set([...phaseColour(bowl / fringeMm()), 255], (y * SIZE + x) * 4);
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [los]);

  return (
    <article className="toy" aria-labelledby="fringe-h">
      <h2 id="fringe-h">Fringe counter <span className="src">doc 03 §6</span></h2>
      <p className="muted">
        Radar interferometry measures motion toward or away from the satellite, in half-wavelengths. One colour cycle
        is {fringeMm().toFixed(2)} mm along the line of sight for Sentinel-1's 5.55 cm C-band. Sink the ground and count the rings.
      </p>
      <div className="toy-split">
        <canvas ref={ref} className="map" style={{ width: SIZE }} width={SIZE} height={SIZE} role="img" aria-label={`Interferogram of a subsidence bowl showing ${fringes.toFixed(1)} fringes`} />
        <div>
          <Slider label="Vertical subsidence" value={subsidence} min={0} max={300} step={1} onChange={setSubsidence} display={`${subsidence} mm`} />
          <Slider label="Incidence angle θ" value={incidence} min={29} max={46} step={0.5} onChange={setIncidence} display={`${incidence.toFixed(1)}°`} />
        </div>
      </div>
      <Readout items={[["line of sight", `${los.toFixed(1)} mm`], ["fringes", fringes.toFixed(2)], ["LOS / vertical", Math.cos((incidence * Math.PI) / 180).toFixed(3)]]} />
      <p className="verdict">
        {subsidence} mm of pure sinking reads as {los.toFixed(1)} mm along a {incidence.toFixed(1)}° line of sight: {fringes.toFixed(1)} fringes.
        Turning LOS back into vertical needs the assumption that nothing moved sideways; the page states it whenever it does.
      </p>
    </article>
  );
}
