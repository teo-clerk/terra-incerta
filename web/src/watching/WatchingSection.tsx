// "What is watching this place?" in the point card (fusion phase 3, stage 5): collapsed at first; opening it fetches the
// satellite catalogue from this site (nothing else), then says how many Galileo satellites are above the place now,
// with a sky plot of every navigation satellite above its horizon, and which satellites it can see with the eye in the
// next day (Sky tonight, ported from God's Eye View: see passes.ts). Times are the clock's, in UTC, like the clock.

import { useCallback, useEffect, useMemo, useState } from "react";
import type { CatalogueObject, FeedName } from "../catalogue/decode";
import type { CatalogueView } from "../catalogue/useCatalogue";
import { formatTime } from "../lib/format";
import { compassWords } from "./compass";
import { Mark, SkyPlot } from "./SkyPlot";
import { CONSTELLATIONS, gnssSky, OVERHEAD_MIN_ELEV_DEG, overhead, skyTonight, tonightCandidates, type TonightPass } from "./sky";

type Props = { latDeg: number; lonDeg: number; at: Date; view: CatalogueView; onOpen: (feed: FeedName, norad: number) => void };

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
/** Sky tonight is worked out for blocks of six hours of clock time, so a day ahead of the clock is always in it: from
 * half an hour before the block (a pass under way at its start keeps its true rise and direction) to half an hour past
 * thirty hours (a pass rising just inside the day keeps its true set). */
const TONIGHT_BLOCK_MS = 6 * HOUR_MS;
const TONIGHT_LEAD_MS = HOUR_MS / 2;
const TONIGHT_SPAN_H = 31;
const SHOWN_PASSES = 10;

/** The passes worked out for a place and a block of clock time; kept, for the same place, until the next block's are
 * ready, so the list does not blink each six hours of clock time. */
type Tonight = { place: string; block: number; passes: TonightPass[] } | { place: string; block: number; failed: true };

function passLine(p: TonightPass): string {
  return `${formatTime(new Date(p.riseMs))} to ${formatTime(new Date(p.setMs))} UTC, from the ${compassWords(p.riseAzDeg)} to the ${compassWords(p.setAzDeg)}, highest ${Math.round(p.maxElevDeg)}° in the ${compassWords(p.maxAzDeg)}`;
}

function Galileo({ objects, latDeg, lonDeg, at }: { objects: readonly CatalogueObject[]; latDeg: number; lonDeg: number; at: Date }) {
  const minute = Math.floor(at.getTime() / MINUTE_MS);
  const sky = useMemo(() => gnssSky(objects, latDeg, lonDeg, minute * MINUTE_MS), [objects, latDeg, lonDeg, minute]);
  const counts = CONSTELLATIONS.map((c) => ({ c, above: sky.filter((p) => p.constellation === c).length, high: overhead(sky, c) }));
  const galileo = counts[0].high;
  const label = `Sky plot at ${formatTime(new Date(minute * MINUTE_MS))} UTC: ${counts.map(({ c, above }) => `${above} ${c}`).join(", ")} above the horizon.`;
  return (
    <>
      <h3 className="watch-h">Galileo over your head</h3>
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

function SkyTonight({ passes, failed, onRetry, onOpen }: { passes: readonly TonightPass[]; failed: boolean; onRetry: () => void; onOpen: Props["onOpen"] }) {
  return (
    <>
      <h3 className="watch-h">Sky tonight</h3>
      {failed && <div className="card-actions"><button type="button" className="tile-button" onClick={onRetry}>Work them out again</button></div>}
      {passes.length > 0 && (
        <ul className="sat-list tonight-list" role="list" aria-label="Passes to see with the eye">
          {passes.slice(0, SHOWN_PASSES).map((p) => (
            <li key={`${p.norad}-${p.riseMs}`}>
              <button type="button" className="sat-row finder-row" onClick={() => onOpen("catalogue", p.norad)}>
                <span className="sat-name">{p.name}</span>{", "}
                <span className="sat-kind">{passLine(p)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {passes.length > SHOWN_PASSES && <p className="drawer-note">And {passes.length - SHOWN_PASSES} more later.</p>}
      <p className="drawer-note">
        From CelesTrak&rsquo;s brightest-satellites group and the two crewed stations, in orbits low enough to see: a pass
        counts when the satellite is in sunlight while your sky is dark (the Sun 6° or more below the horizon) and it climbs
        above 10°. How bright it looks is not estimated: the catalogue gives no sizes.
      </p>
    </>
  );
}

/** Sky tonight's passes for the place, worked out for the clock's six-hour block; the last block's stay until then. */
function useTonight(objects: readonly CatalogueObject[] | null, latDeg: number, lonDeg: number, at: Date): { tonight: Tonight | null; retry: () => void } {
  const block = Math.floor(at.getTime() / TONIGHT_BLOCK_MS) * TONIGHT_BLOCK_MS;
  const place = `${latDeg},${lonDeg}`;
  const [tonight, setTonight] = useState<Tonight | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!objects) return;
    const abort = new AbortController();
    skyTonight(tonightCandidates(objects), latDeg, lonDeg, block - TONIGHT_LEAD_MS, abort.signal, TONIGHT_SPAN_H)
      .then((passes) => setTonight({ place, block, passes }))
      .catch((error: unknown) => {
        if (abort.signal.aborted) return;
        window.reportError(error);
        setTonight({ place, block, failed: true });
      });
    return () => abort.abort(new Error("left"));
  }, [objects, latDeg, lonDeg, block, place, attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { tonight: tonight?.place === place ? tonight : null, retry };
}

export function WatchingSection({ latDeg, lonDeg, at, view, onOpen }: Props) {
  const [open, setOpen] = useState(false);
  const load = view.feeds.catalogue;
  const objects = open && load.state === "ready" ? load.loaded.objects : null;
  const { tonight, retry } = useTonight(objects, latDeg, lonDeg, at);
  const now = at.getTime();
  const passes = tonight && "passes" in tonight ? tonight.passes.filter((p) => p.setMs > now && p.riseMs < now + 24 * HOUR_MS) : [];
  const failed = tonight !== null && "failed" in tonight;
  // One live region, always there; only its text changes, and only with the state of what is being worked out.
  const status = !open ? ""
    : load.state === "failed" ? "The satellite catalogue could not be loaded."
    : load.state !== "ready" ? "Loading the satellite catalogue from this site…"
    : failed ? "The passes could not be worked out."
    : !tonight ? "Working out tonight’s passes…"
    : passes.length === 0 ? "No satellite in the list can be seen from here in the next day."
    : `${passes.length} pass${passes.length === 1 ? "" : "es"} to see with the eye in the next day.`;
  return (
    <details className="deeper" onToggle={(e) => { const o = e.currentTarget.open; setOpen(o); if (o) view.need(); }}>
      <summary>What is watching this place?</summary>
      <div className="deeper-body">
        <p role="status" className="drawer-note">{status}</p>
        {open && load.state === "failed" && <div className="card-actions"><button type="button" className="tile-button" onClick={() => view.retry("catalogue")}>Try again</button></div>}
        {objects && (
          <>
            <Galileo objects={objects} latDeg={latDeg} lonDeg={lonDeg} at={at} />
            <SkyTonight passes={passes} failed={failed} onRetry={retry} onOpen={onOpen} />
          </>
        )}
      </div>
    </details>
  );
}
