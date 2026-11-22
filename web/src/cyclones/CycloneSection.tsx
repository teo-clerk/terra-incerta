// The forecast inside a matched EONET storm's card (fusion phase 4, stages 4 and 5): its source's forecast point by
// point and what the cone drawn from the storm's mark is.

import { CONE_IS, ForecastList } from "./CycloneCard";
import type { Cyclone } from "./cyclone";

export function CycloneSection({ cyclone: c }: { cyclone: Cyclone }) {
  return (
    <section className="evidence" aria-labelledby="evidence-forecast">
      <h3 id="evidence-forecast" className="watch-h">Forecast track</h3>
      <ForecastList c={c} />
      {c.cone && <p className="sheet-small">{CONE_IS} Drawn from the storm&rsquo;s mark, fading as the forecast ages.</p>}
      <p className="sheet-small">
        From {c.source === "GDACS" ? "GDACS, whose alerts are automatic and not reviewed by people" : "NOAA's National Hurricane Center"}
        {c.report && <>; <a href={c.report} target="_blank" rel="noopener noreferrer">its report</a></>}.
      </p>
    </section>
  );
}
