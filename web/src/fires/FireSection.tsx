// FIRMS's detections inside a matched EONET wildfire's card (fusion phase 4, stage 3): how many within 10 km of its
// latest report in the file's 24 hours, the newest, and the strongest.

import { formatDate } from "../lib/format";
import { hhmm, mw, satelliteWords, type Fire } from "./fire";
import { DETECTION_IS } from "./FireCard";

export function FireSection({ fires }: { fires: readonly Fire[] }) {
  const detections = fires.reduce((n, f) => n + f.detections, 0);
  const last = Math.max(...fires.map((f) => f.lastMs));
  const strongest = Math.max(...fires.map((f) => f.frpMax));
  const bits = fires.reduce((b, f) => b | f.satellites, 0);
  return (
    <section className="evidence" aria-labelledby="evidence-fires">
      <h3 id="evidence-fires" className="watch-h">Seen burning from orbit</h3>
      <p>
        NASA FIRMS: {detections.toLocaleString("en-GB")} detection{detections === 1 ? "" : "s"} within 10 km of its latest report in the last
        24 hours of data, the newest at {hhmm(last)} UTC on {formatDate(new Date(last))}, by {satelliteWords(bits)}; strongest {mw(strongest)}.
      </p>
      <p className="sheet-small">{DETECTION_IS}</p>
    </section>
  );
}
