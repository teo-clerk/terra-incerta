// A tropical cyclone's card (fusion phase 4, stages 4 and 5), for one no EONET storm matches: its strength and winds,
// the forecast point by point, what the cone is, and from whom the forecast comes (GDACS's alerts are automatic).

import { ageSentence } from "../feeds/state";
import type { FeedFile } from "../feeds/load";
import { formatDate } from "../lib/format";
import { Card, Deeper } from "../ui/Card";
import { classWords, displayName, windWords, type Cyclone, type CycloneRecord } from "./cyclone";

export const CONE_IS = "The cone is where the forecaster expects the storm's centre to be, about two times in three; the storm's winds reach well beyond it, and the cone says nothing about its size.";
const NHC_IS = "From NOAA's National Hurricane Center as published, with the cone's outline simplified for the globe. For any decision, NHC's own advisory is the official one.";
const GDACS_IS = "GDACS's alerts are automatic: made by its models from the forecasting agency's track and not reviewed by people before they are issued. They do not replace the official warnings of the country concerned.";

const hhmm = (ms: number) => new Date(ms).toISOString().slice(11, 16);
const when = (ms: number) => `${formatDate(new Date(ms))}, ${hhmm(ms)} UTC`;

export function cycloneSub(c: Cyclone): string {
  const now = c.track.at(-1)?.class ?? c.forecast[0]?.class ?? null;
  const strength = now ? classWords(now) : "Tropical cyclone";
  const winds = c.max_wind_kmh ? `, ${windWords(c.max_wind_kmh)} at its strongest` : "";
  return `${strength.charAt(0).toUpperCase()}${strength.slice(1)}${winds}.`;
}

export function ForecastList({ c }: { c: Cyclone }) {
  if (c.issuedMs === null || c.forecast.length === 0) return <p className="sheet-small">No forecast track in this file.</p>;
  return (
    <>
      <p className="list-lead">Forecast issued {when(c.issuedMs)}{c.agency ? ` by ${c.agency}` : ""}:</p>
      <ul className="plain-list">
        {c.forecast.map((p, i) => <li key={p.at}>{when(c.forecastMs[i])}: {classWords(p.class)}, at {Math.abs(p.lat).toFixed(1)}° {p.lat >= 0 ? "N" : "S"}, {Math.abs(p.lon).toFixed(1)}° {p.lon >= 0 ? "E" : "W"}</li>)}
      </ul>
    </>
  );
}

type Props = { cyclone: Cyclone; file: FeedFile<CycloneRecord[]>; now: Date; onBack: (() => void) | null; onClose: () => void };

export function CycloneCard({ cyclone: c, file, now, onBack, onClose }: Props) {
  return (
    <Card cardKey={`cyclone-${c.id}`} kicker={`Tropical cyclone · ${c.source}`} title={displayName(c)} sub={cycloneSub(c)} onBack={onBack} onClose={onClose}>
      <dl className="readout">
        {c.alert && <div><dt>GDACS alert</dt><dd>{c.alert.charAt(0).toUpperCase() + c.alert.slice(1)}</dd></div>}
        {c.agency && <div><dt>Forecast by</dt><dd>{c.agency}</dd></div>}
        {c.countries && <div className="readout-wide"><dt>Countries in its path</dt><dd>{c.countries}</dd></div>}
      </dl>
      <ForecastList c={c} />
      {c.cone && <p className="sheet-small">{CONE_IS}</p>}
      {c.report && <p className="sheet-small"><a href={c.report} target="_blank" rel="noopener noreferrer">{c.source}&rsquo;s report</a> (opens {new URL(c.report).hostname}).</p>}
      <Deeper title="How sure">
        <p>{c.source === "GDACS" ? GDACS_IS : NHC_IS}</p>
        <p>
          No storm in NASA EONET&rsquo;s list matches it by name within 500 km, so it has a mark of its own. {file.attribution},{" "}
          {ageSentence(file.trueAt, now)}.{file.partial.length > 0 && ` Missing from this file: ${file.partial.join("; ")}.`}
        </p>
      </Deeper>
    </Card>
  );
}
