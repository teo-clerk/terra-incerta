// "What is watching this place?" in the point card (fusion phase 3, stage 5): collapsed at first. Opening it says at
// once which geostationary weather satellites stare at the place and how slanted their view is (phase 5, stage 5:
// geometry only, nothing fetched); then it fetches the satellite catalogue from this site (nothing else), says how
// many Galileo satellites are above the place now,
// with a sky plot of every navigation satellite above its horizon, and which satellites it can see with the eye in the
// next day (Sky tonight, ported from God's Eye View: see passes.ts). Times are the clock's, in UTC, like the clock.

import { useCallback, useEffect, useMemo, useState } from "react";
import type { CatalogueObject, FeedName } from "../catalogue/decode";
import type { CatalogueView } from "../catalogue/useCatalogue";
import { formatTime } from "../lib/format";
import { compassWords } from "./compass";
import { eyeLine, eyesOn, WELL_SEEN_DEG, wellSeen } from "./geostationary";
import { Mark, SkyPlot } from "./SkyPlot";
import { CONSTELLATIONS, gnssSky, OVERHEAD_MIN_ELEV_DEG, overhead, skyTonight, tonightCandidates, tonightWindow, type TonightPass } from "./sky";

/** A red or amber cell of the interference map under the place, at the clock's time, while the map is on (gnss/). */
export interface NavigationHere {
  /** The cell's id, for its card. */
  id: string;
  level: "medium" | "high";
  aircraft: number;
  degraded: number;
  /** The scan's time, "09:00 UTC". */
  when: string;
}
export type WatchingProps = {
  latDeg: number; lonDeg: number; at: Date; view: CatalogueView; onOpen: (feed: FeedName, norad: number) => void;
  navigation?: NavigationHere | null;
  /** Opens the cell's own card (its counts and how sure), by keyboard as well as by a click on the globe. */
  onOpenCell?: (id: string) => void;
  /** The nearest road camera within 15 km of the place (cameras/), while their list is in. */
  camera?: { id: string; words: string } | null;
  onOpenCamera?: (id: string) => void;
  /** For a place in Finland while the road cameras are off: turns them on. */
  onCamerasOn?: () => void;
};
type Props = WatchingProps & { onStatus: (status: string) => void };

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const SHOWN_PASSES = 10;

/** The passes worked out for a place and a block of clock time; kept, for the same place, until the next block's are
 * ready, so the list does not blink each six hours of clock time. */
type Tonight = { place: string; block: number; passes: TonightPass[] } | { place: string; block: number; failed: true };

function passLine(p: TonightPass): string {
  return `${formatTime(new Date(p.riseMs))} to ${formatTime(new Date(p.setMs))} UTC, from the ${compassWords(p.riseAzDeg)} to the ${compassWords(p.setAzDeg)}, highest ${Math.round(p.maxElevDeg)}° in the ${compassWords(p.maxAzDeg)}`;
}

/** The measured counts first, the reading second, as the cell's own card gives them. */
export const navigationLine = (n: NavigationHere): string =>
  `In the scan at ${n.when}, ${n.degraded} of the ${n.aircraft} aircraft heard near here reported low navigation accuracy (${n.level} in gpsjam.org's bands). ` +
  "That is the pattern GPS jamming or spoofing nearby leaves; a receiver here, Galileo's included, could be affected. It is not proof.";

type GalileoProps = {
  objects: readonly CatalogueObject[]; latDeg: number; lonDeg: number; at: Date;
  navigation: NavigationHere | null; onOpenCell?: (id: string) => void;
};

function Galileo({ objects, latDeg, lonDeg, at, navigation, onOpenCell }: GalileoProps) {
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
      {navigation && (
        <p className="caveat">
          {navigationLine(navigation)}
          {onOpenCell && <>{" "}<button type="button" className="link-button" onClick={() => onOpenCell(navigation.id)}>The cell&rsquo;s counts</button></>}
        </p>
      )}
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

/** A road camera near the place, by the clicked place (never the visitor's own position); or, in Finland while the
 * cameras are off, the offer to turn them on. Its picture is asked only once its own card opens. */
function RoadCamera({ camera, onOpenCamera, onCamerasOn }: Pick<WatchingProps, "camera" | "onOpenCamera" | "onCamerasOn">) {
  if (camera && onOpenCamera) {
    return (
      <>
        <h3 className="watch-h">A road camera near it</h3>
        <p>{camera.words} <button type="button" className="link-button" onClick={() => onOpenCamera(camera.id)}>Open its card</button></p>
      </>
    );
  }
  if (!onCamerasOn) return null;
  return (
    <>
      <h3 className="watch-h">A road camera near it?</h3>
      <p>Finland&rsquo;s road cameras are off. <button type="button" className="link-button" onClick={onCamerasOn}>Turn them on</button></p>
    </>
  );
}

function Staring({ latDeg, lonDeg }: { latDeg: number; lonDeg: number }) {
  const eyes = eyesOn(latDeg, lonDeg);
  return (
    <>
      <h3 className="watch-h">Weather satellites staring at it</h3>
      <p>
        {eyes.some(wellSeen)
          ? "Geostationary satellites hang over the equator and picture the same half of the Earth all day; the higher one stands in this place’s sky, the straighter it looks down, and the sharper its picture here."
          : `None stands ${WELL_SEEN_DEG}° above this place’s horizon: this far north or south, every geostationary picture of it is too slanted to trust.`}
      </p>
      {eyes.length > 0 && (
        <ul className="sky-legend" role="list" aria-label="Geostationary satellites above this place’s horizon">
          {eyes.map((e) => <li key={e.sat.name}>{eyeLine(e)}</li>)}
        </ul>
      )}
      <p className="drawer-note">From their nominal longitudes, on a round Earth: right to about a degree.</p>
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
  const { block, fromMs, hours } = tonightWindow(at.getTime());
  const place = `${latDeg},${lonDeg}`;
  const [tonight, setTonight] = useState<Tonight | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!objects) return;
    const abort = new AbortController();
    skyTonight(tonightCandidates(objects), latDeg, lonDeg, fromMs, abort.signal, hours)
      .then((passes) => setTonight({ place, block, passes }))
      .catch((error: unknown) => {
        if (abort.signal.aborted) return;
        window.reportError(error);
        setTonight({ place, block, failed: true });
      });
    return () => abort.abort(new Error("left"));
  }, [objects, latDeg, lonDeg, block, fromMs, hours, place, attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { tonight: tonight?.place === place ? tonight : null, retry };
}

/** The section's body, a chunk of its own loaded when the section first opens (WatchingSection.tsx is the shell). */
export default function WatchingBody({ latDeg, lonDeg, at, view, onOpen, onStatus, navigation = null, onOpenCell, camera = null, onOpenCamera, onCamerasOn }: Props) {
  const load = view.feeds.catalogue;
  const objects = load.state === "ready" ? load.loaded.objects : null;
  const { tonight, retry } = useTonight(objects, latDeg, lonDeg, at);
  const now = at.getTime();
  const passes = tonight && "passes" in tonight ? tonight.passes.filter((p) => p.setMs > now && p.riseMs < now + 24 * HOUR_MS) : [];
  const failed = tonight !== null && "failed" in tonight;
  // The shell holds the live region (always there, only its text changes); this line shows the same words in place.
  const status = load.state === "failed" ? "The satellite catalogue could not be loaded."
    : load.state !== "ready" ? "Loading the satellite catalogue from this site…"
    : failed ? "The passes could not be worked out."
    : !tonight ? "Working out tonight’s passes…"
    : passes.length === 0 ? "No satellite in the list can be seen from here in the next day."
    : `${passes.length} pass${passes.length === 1 ? "" : "es"} to see with the eye in the next day.`;
  useEffect(() => { onStatus(status); }, [status, onStatus]);
  return (
    <>
      <Staring latDeg={latDeg} lonDeg={lonDeg} />
      <RoadCamera camera={camera} onOpenCamera={onOpenCamera} onCamerasOn={onCamerasOn} />
      <p className="drawer-note" aria-hidden="true">{status}</p>
      {load.state === "failed" && <div className="card-actions"><button type="button" className="tile-button" onClick={() => view.retry("catalogue")}>Try again</button></div>}
      {objects && (
        <>
          <Galileo objects={objects} latDeg={latDeg} lonDeg={lonDeg} at={at} navigation={navigation} onOpenCell={onOpenCell} />
          <SkyTonight passes={passes} failed={failed} onRetry={retry} onOpen={onOpen} />
        </>
      )}
    </>
  );
}
