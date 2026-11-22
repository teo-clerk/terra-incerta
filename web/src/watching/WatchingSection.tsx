// "What is watching this place?" in the point card (fusion phase 3, stage 5): collapsed at first; opening it fetches the
// satellite catalogue from this site (nothing else), then says how many Galileo satellites are above the place now,
// with a sky plot of every navigation satellite above its horizon, and which satellites it can see with the eye in the
// next day (Sky tonight, ported from God's Eye View: see passes.ts). Times are the clock's, in UTC, like the clock.

import { useEffect, useMemo, useState } from "react";
import type { FeedName } from "../catalogue/decode";
import type { CatalogueView } from "../catalogue/useCatalogue";
import { formatTime } from "../lib/format";
import { compassPoint } from "./compass";
import { Mark, SkyPlot } from "./SkyPlot";
import { CONSTELLATIONS, gnssSky, OVERHEAD_MIN_ELEV_DEG, overhead, skyTonight, tonightCandidates, type TonightPass } from "./sky";

type Props = { latDeg: number; lonDeg: number; at: Date; view: CatalogueView; onOpen: (feed: FeedName, norad: number) => void };

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
/** Sky tonight is worked out for blocks of six hours of clock time, thirty hours ahead, so a day ahead is always in it. */
const TONIGHT_BLOCK_MS = 6 * HOUR_MS;
const TONIGHT_SPAN_H = 30;
const SHOWN_PASSES = 10;

type Tonight = { key: string; passes: TonightPass[] } | null;

function passLine(p: TonightPass): string {
  return `${formatTime(new Date(p.riseMs))} to ${formatTime(new Date(p.setMs))} UTC, from the ${compassPoint(p.riseAzDeg)} to the ${compassPoint(p.setAzDeg)}, highest ${Math.round(p.maxElevDeg)}° in the ${compassPoint(p.maxAzDeg)}`;
}

function Galileo({ objects, latDeg, lonDeg, at }: { objects: Parameters<typeof gnssSky>[0]; latDeg: number; lonDeg: number; at: Date }) {
  const minute = Math.floor(at.getTime() / MINUTE_MS);
  const sky = useMemo(() => gnssSky(objects, latDeg, lonDeg, minute * MINUTE_MS), [objects, latDeg, lonDeg, minute]);
  const counts = CONSTELLATIONS.map((c) => ({ c, above: sky.filter((p) => p.constellation === c).length, high: overhead(sky, c) }));
  const galileo = counts[0].high;
  const label = `Sky plot at ${formatTime(new Date(minute * MINUTE_MS))} UTC: ${counts.map(({ c, above }) => `${above} ${c}`).join(", ")} above the horizon.`;
  return (
    <>
      <h4 className="watch-h">Galileo over your head</h4>
      <p>
        {galileo} of Europe&rsquo;s Galileo satellites {galileo === 1 ? "is" : "are"} more than {OVERHEAD_MIN_ELEV_DEG}° above this place&rsquo;s
        horizon at {formatTime(new Date(minute * MINUTE_MS))} UTC; a receiver needs four to fix where it is.
      </p>
      <SkyPlot points={sky} label={label} />
      <ul className="sky-legend" role="list">
        {counts.map(({ c, above, high }) => (
          <li key={c}>
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><Mark c={c} x={6} y={6} /></svg>
            {c}: {above} above the horizon, {high} above {OVERHEAD_MIN_ELEV_DEG}°
          </li>
        ))}
      </ul>
    </>
  );
}

function SkyTonight({ objects, latDeg, lonDeg, at, onOpen }: { objects: Parameters<typeof tonightCandidates>[0]; latDeg: number; lonDeg: number; at: Date; onOpen: Props["onOpen"] }) {
  const block = Math.floor(at.getTime() / TONIGHT_BLOCK_MS) * TONIGHT_BLOCK_MS;
  const key = `${latDeg},${lonDeg},${block}`;
  const [tonight, setTonight] = useState<Tonight>(null);
  useEffect(() => {
    const abort = new AbortController();
    skyTonight(tonightCandidates(objects), latDeg, lonDeg, block, abort.signal, TONIGHT_SPAN_H)
      .then((passes) => setTonight({ key, passes }))
      .catch(() => undefined);
    return () => abort.abort(new Error("left"));
  }, [objects, latDeg, lonDeg, block, key]);
  const now = at.getTime();
  const ready = tonight?.key === key;
  const ahead = ready ? tonight.passes.filter((p) => p.setMs > now && p.riseMs < now + 24 * HOUR_MS) : [];
  return (
    <>
      <h4 className="watch-h">Sky tonight</h4>
      <p role="status" className="drawer-note">
        {!ready ? "Working out the passes…" : ahead.length === 0 ? "No satellite in the list can be seen from here in the next day." : `${ahead.length} pass${ahead.length === 1 ? "" : "es"} to see with the eye in the next day.`}
      </p>
      {ahead.length > 0 && (
        <ul className="sat-list tonight-list" role="list" aria-label="Passes to see with the eye">
          {ahead.slice(0, SHOWN_PASSES).map((p) => (
            <li key={`${p.norad}-${p.riseMs}`}>
              <button type="button" className="sat-row finder-row" onClick={() => onOpen("catalogue", p.norad)}>
                <span className="sat-name">{p.name}</span>
                <span className="sat-kind">{passLine(p)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {ahead.length > SHOWN_PASSES && <p className="drawer-note">And {ahead.length - SHOWN_PASSES} more later.</p>}
      <p className="drawer-note">
        From CelesTrak&rsquo;s brightest-satellites group and the two crewed stations: a pass counts when the satellite is in
        sunlight while your sky is dark (the Sun 6° or more below the horizon) and it climbs above 10°. How bright it looks
        is not estimated: the catalogue gives no sizes.
      </p>
    </>
  );
}

export function WatchingSection({ latDeg, lonDeg, at, view, onOpen }: Props) {
  const [open, setOpen] = useState(false);
  const load = view.feeds.catalogue;
  const status = !open ? "" : load.state === "ready" ? "" : load.state === "failed" ? "The satellite catalogue could not be loaded." : "Loading the satellite catalogue from this site…";
  return (
    <details className="deeper" onToggle={(e) => { const o = e.currentTarget.open; setOpen(o); if (o) view.need(); }}>
      <summary>What is watching this place?</summary>
      <div className="deeper-body">
        <p role="status" className="drawer-note">{status}</p>
        {open && load.state === "failed" && <button type="button" className="link-button" onClick={() => view.retry("catalogue")}>Try again</button>}
        {open && load.state === "ready" && (
          <>
            <Galileo objects={load.loaded.objects} latDeg={latDeg} lonDeg={lonDeg} at={at} />
            <SkyTonight objects={load.loaded.objects} latDeg={latDeg} lonDeg={lonDeg} at={at} onOpen={onOpen} />
          </>
        )}
      </div>
    </details>
  );
}
