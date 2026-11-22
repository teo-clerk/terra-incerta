// The mapped perimeter inside a matched EONET wildfire's card (fusion phase 4, stage 2), and, once the site has
// measured the burned area at 10 m, the two areas side by side with the reasons they differ.

import { areaWords, perimeterSummary, type Perimeter } from "./perimeter";

export const PERIMETER_CAVEAT = "A perimeter is drawn by the agencies from aircraft infrared, GPS walks or satellite pictures, at the time it says; it holds unburned islands inside it, and the fire may have moved since.";

type Props = {
  perimeters: readonly Perimeter[];
  /** The burned area measured at 10 m (km²) and the box it was counted over, once measured. */
  measured: { burnedKm2: number; boxKm2: number } | null;
};

const km2 = (v: number) => `${v < 10 ? v.toFixed(1) : Math.round(v).toLocaleString("en-GB")} km²`;

export function PerimeterSection({ perimeters, measured }: Props) {
  const mapped = perimeters.reduce((sum, p) => sum + (p.hectares ?? 0), 0);
  const reported = perimeters.some((p) => p.hectares !== null);
  return (
    <section className="evidence" aria-labelledby="evidence-perimeter">
      <h3 id="evidence-perimeter" className="watch-h">Mapped perimeter</h3>
      {perimeters.map((p) => <p key={p.id}>{p.name ? `${p.name}: ` : ""}{perimeterSummary(p)}</p>)}
      {measured && reported && (
        <p>
          Measured burned at 10 m: {km2(measured.burnedKm2)} of the {km2(measured.boxKm2)} box; the mapped perimeter{perimeters.length > 1 ? "s" : ""}: {areaWords(mapped)}.
          {" "}They differ by design: the perimeter holds unburned islands and can reach beyond the box, while the 10 m count leaves out
          what cloud, smoke or low severity hide from it.
        </p>
      )}
      <p className="sheet-small">From NIFC&rsquo;s WFIGS perimeters, the United States&rsquo; only; drawn on the globe in pale orange. {PERIMETER_CAVEAT}</p>
    </section>
  );
}
