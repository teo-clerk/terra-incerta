// A point on Earth's card: which satellite images it next, its latest real Sentinel-2 picture (streamed onto the globe
// only on request), and every section the observatory cannot support yet, said as plainly as a cancelled departure.

import { useEffect, useState, type ReactNode } from "react";
import { apiAvailable, fetchDossier } from "../lib/api";
import type { DossierSection } from "../lib/types";
import type { Departure } from "../fieldguide/departures";
import { NextPasses } from "../fieldguide/NextPasses";
import { Card, Deeper } from "../ui/Card";
import { Icon } from "../ui/Icon";
import { OriginBadge } from "../ui/OriginBadge";
import { POINT_ZOOM } from "../globe/terrain";
import { tileKmAt } from "../lib/tileSize";
import type { Place } from "./PlaceFinder";
import { ELEVATION_NOTE, elevationText, type Elevation } from "./elevation";
import { hemi } from "./search";
import { nextPhoto } from "./nextPhoto";
import type { Sight } from "./sights";
import { stopOf } from "./tour";
import { PictureRegion } from "../sentinel2/PictureRegion";
import { SceneSection } from "../sentinel2/SceneSection";
import { regionAround } from "../sentinel2/stac";
import type { Mode } from "../sentinel2/bands";
import type { SceneView } from "../sentinel2/useScene";
import { boxSentText, boxText } from "../sentinel2/words";
import { StreetPhotosSection } from "../streetPhotos/StreetPhotosSection";

/** What the static build cannot know yet, said in so many words (doc 00 §6: abstain, do not guess). */
const NOT_YET: { title: string; reason: string }[] = [
  { title: "Places like this", reason: "Needs the embedding store, built from the AlphaEarth export, which has not been made. Every match will be shown against the score pure noise reaches." },
  { title: "Habitat", reason: "No habitat model has passed its evaluation yet. Sensitive species will never be mapped finer than their protection policy allows." },
  { title: "Change since 2017", reason: "Needs two years of embeddings and a change score calibrated against noise." },
  { title: "Land cover here", reason: "Switch on the WorldCover layer to see it; reading one pixel's class needs the observatory API, which this static site does not use." },
];

function ApiSections({ place }: { place: Place }) {
  const [state, setState] = useState<{ sections: DossierSection[] } | { error: string } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    setState(null);
    fetchDossier(place.lat, place.lon, controller.signal)
      .then((sections) => !controller.signal.aborted && setState({ sections }))
      .catch((e: unknown) => !controller.signal.aborted && setState({ error: e instanceof Error ? e.message : String(e) }));
    return () => controller.abort();
  }, [place]);
  if (state === null) return <p className="sheet-small">Asking the observatory API…</p>;
  if ("error" in state) return <p className="sheet-small error-text">The observatory API is unreachable ({state.error}); nothing is shown rather than something stale.</p>;
  return (
    <ul className="evidence">
      {state.sections.map((s) => (
        <li key={s.key} className={s.abstained ? "evidence-row abstained" : "evidence-row"}>
          <span className="evidence-title">{s.title}</span>
          {s.abstained ? <span className="badge badge-abstain">No evidence yet</span> : <OriginBadge origin={s.origin} />}
          <span className="evidence-why">{s.abstained ? s.reason : `${s.value ?? ""} ${s.detail ?? ""}`}</span>
        </li>
      ))}
    </ul>
  );
}

/** The layer read on top, and its value at this point, for the card (phones have no cursor to hover with). */
export type OverlayHere = { title: string; day: string; text: string; tileKm: number; producer: string };

type Props = {
  /** One of the places worth a look: why it matters and what to look for come first. */
  sight: Sight | null;
  place: Place;
  title: string;
  sub: string;
  elevation: Elevation;
  overlay: OverlayHere | null;
  rows: Departure[];
  issued: Date | null;
  now: Date;
  scene: SceneView;
  sceneAsked: boolean;
  onSceneAsk: (on: boolean) => void;
  onSceneFly: () => void;
  onSceneMoment: () => void;
  onSceneMode: (mode: Mode) => void;
  onSatellite: (norad: number) => void;
  /** Flies on to the tour's next place (tour.ts). */
  onSight: (s: Sight) => void;
  /** "What is watching this place?" (watching/WatchingSection.tsx), after the next passes. */
  watching?: ReactNode;
  onBack: (() => void) | null;
  onClose: () => void;
};

const sends = (wide: boolean) => `each place you open now sends ${boxSentText(wide)}, snapped to 0.05°, to Element 84 Earth Search, and the parts of its picture you look at are read from Amazon's servers.`;

/** What opening this card fetched, and from whom: the tiles around the point say roughly where it is, though the
 * point itself is not sent. */
function Privacy({ online, overlay, lat }: { online: boolean; overlay: OverlayHere | null; lat: number }) {
  const km = (n: number) => n.toLocaleString("en-GB");
  const reading = overlay ? `, and the reading of the layer on top from its map tile around here (about ${km(overlay.tileKm)} km across) at ${overlay.producer}` : "";
  const fetched = `Its height comes from the relief tile around it (about ${km(tileKmAt(lat, POINT_ZOOM))} km across) on Amazon's servers${reading}, as the globe fetches tiles for everything in view`;
  return (
    <p className="sheet-small sheet-privacy">
      {online
        ? `Coordinates are rounded to about 1 km before they are sent to the observatory API, and logged no finer; street photos, if you ask for them, send the point to Panoramax to about 10 m. ${fetched}.`
        : `Passes are computed in your browser. ${fetched}: the point itself is not sent unless you ask for the picture or for street photos.`}
    </p>
  );
}

function NotYet({ place, online }: { place: Place; online: boolean }) {
  if (online) return <ApiSections place={place} />;
  return (
    <ul className="evidence">
      {NOT_YET.map((s) => (
        <li key={s.title} className="evidence-row abstained">
          <span className="evidence-title">{s.title}</span>
          <span className="badge badge-abstain">No evidence yet</span>
          <span className="evidence-why">{s.reason}</span>
        </li>
      ))}
    </ul>
  );
}

function Overlay({ overlay }: { overlay: OverlayHere }) {
  return (
    <p className="overlay-here">
      <span className="overlay-what">{overlay.title}, {overlay.day}</span>
      <span className="overlay-value">{overlay.text}</span>
    </p>
  );
}

function Height({ elevation }: { elevation: Elevation }) {
  const text = elevation.status === "ready" ? elevationText(elevation.metres)
    : elevation.status === "failed" ? "Height unavailable: the elevation tile did not load" : "Reading the height…";
  return (
    <div className="height">
      <p className="height-line" aria-live="polite">{text}</p>
      <Deeper title="How sure"><p>{ELEVATION_NOTE}</p></Deeper>
    </div>
  );
}

/** The answer first: who images this place next, and when, in one sentence. The list below has every pass. */
function Answer({ rows, now, mine }: { rows: Departure[]; now: Date; mine: boolean }) {
  const { lead, detail } = nextPhoto({ rows, now, real: new Date(), mine });
  return (
    <div className="answer">
      <p className="card-plain">{lead}</p>
      <p className="answer-detail"><span className="badge badge-forecast">Forecast</span> {detail}</p>
    </div>
  );
}

/** On a place worth a look: where it stands in the tour, and the way on. */
function TourStep({ sight, onSight }: { sight: Sight; onSight: (s: Sight) => void }) {
  const stop = stopOf(sight.id);
  if (!stop) return null;
  return (
    <div className="tour-step">
      <span className="tour-count">Place {stop.number} of {stop.of}</span>
      <button type="button" className="sign-button small" onClick={() => onSight(stop.next)}>
        <span>Next: {stop.next.name}</span><Icon name="arrow" size={16} />
      </button>
    </div>
  );
}

/** A point on Earth: who photographs it next, its latest real picture on request, and what cannot be said yet. */
export function PointCard({ place, sight, title, sub, elevation, overlay, rows, issued, now, scene, sceneAsked, onSceneAsk, onSceneFly, onSceneMoment, onSceneMode, onSatellite, onSight, watching, onBack, onClose }: Props) {
  const online = apiAvailable();
  const coords = `${hemi(place.lat, "N", "S")} · ${hemi(place.lon, "E", "W")}`;
  return (
    <Card cardKey={`point-${place.lat.toFixed(4)},${place.lon.toFixed(4)}`} kicker={place.mine ? "Your location" : sight ? "Worth a look" : "A point on Earth"}
      title={place.mine ? "You are here" : title} sub={<>{sub && <>{sub}<br /></>}<span className="mono">{coords}</span></>}
      onBack={onBack} onClose={onClose}>
      {sight && <TourStep sight={sight} onSight={onSight} />}
      {sight && <p className="card-plain">{sight.why}</p>}
      {sight && <p><strong>Look for:</strong> {sight.look}</p>}
      {!sight && <Answer rows={rows} now={now} mine={place.mine ?? false} />}
      {/* Always present, so the reading is announced when it arrives. */}
      <div aria-live="polite">{overlay && <Overlay overlay={overlay} />}</div>
      {/* The main action: the place's latest real picture, still behind its own press (it sends the place's box). */}
      <PictureRegion title="The latest real picture" offered asked={sceneAsked} sends={sends(scene.wide)} onStop={() => onSceneAsk(false)}>
        <SceneSection view={scene} point={place} boxText={boxText(regionAround(place.lat, place.lon))}
          onAsk={() => onSceneAsk(true)} onFly={onSceneFly} onMoment={onSceneMoment} onMode={onSceneMode} />
      </PictureRegion>
      <Height elevation={elevation} />
      <h3 className="sheet-h">Who photographs it next</h3>
      <NextPasses rows={rows} now={now} issued={issued} onSatellite={onSatellite} label="Next images of this place by each satellite" />
      {watching}
      <StreetPhotosSection lat={place.lat} lon={place.lon} />
      <Deeper title="What this observatory cannot say yet">
        <NotYet place={place} online={online} />
      </Deeper>
      <Privacy online={online} overlay={overlay} lat={place.lat} />
    </Card>
  );
}
