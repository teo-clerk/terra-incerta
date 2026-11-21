// What an event's card offers at 10 m, by kind: a fire, its pictures before and after; a volcano, its newest clear
// picture in infrared; sea ice, its newest picture (Sentinel-2 images coasts, not the open ocean, so it often has
// none); a storm or a quake, nothing, with the reason.

import { memo } from "react";
import type { Mode } from "../sentinel2/bands";
import { PairSection } from "../sentinel2/PairSection";
import { PictureRegion } from "../sentinel2/PictureRegion";
import { SceneSection } from "../sentinel2/SceneSection";
import { regionAround } from "../sentinel2/stac";
import type { PairView } from "../sentinel2/usePair";
import type { SceneView } from "../sentinel2/useScene";
import { boxSentText, boxText } from "../sentinel2/words";
import { latestReport } from "./track";
import type { EarthEvent, EventKind } from "./types";

type Props = {
  event: EarthEvent;
  pair: PairView;
  scene: SceneView;
  asked: boolean;
  onAsk: (on: boolean) => void;
  onFly: () => void;
  onMoment: () => void;
  onSceneMode: (mode: Mode) => void;
  onPairMode: (mode: Mode) => void;
};

/** The section's heading for each kind. */
export const PICTURE_TITLE: Readonly<Record<EventKind, string>> = {
  fire: "Before and after at 10 m",
  volcano: "The latest real picture",
  ice: "The latest real picture",
  storm: "No 10 m picture",
  quake: "No 10 m picture",
};

/** Sentinel-2 images land and coasts, not storms' ground or a quake's movement. */
const OFFERED: Readonly<Record<EventKind, boolean>> = { fire: true, volcano: true, ice: true, storm: false, quake: false };

const sends = (wide: boolean) => `each place and event you open now sends ${boxSentText(wide)}, snapped to 0.05°, to Element 84 Earth Search, and the parts of its pictures you look at are read from Amazon's servers.`;

function Offer({ event, pair, scene, onAsk, onFly, onMoment, onSceneMode, onPairMode }: Omit<Props, "asked">) {
  const at = latestReport(event);
  const point = { lat: at.lat, lon: at.lon };
  const box = boxText(regionAround(at.lat, at.lon));
  if (event.kind === "storm") {
    return <p className="sheet-small">From above, a storm is the tops of its clouds: a 10 m picture would show nothing of the ground beneath, so none is offered. See it from orbit shows the storm itself in the daily wide pictures.</p>;
  }
  if (event.kind === "quake") {
    return (
      <p className="sheet-small">
        An earthquake seldom shows in a picture, so none is offered. Radar shows the ground&apos;s movement instead: see how two
        passes become a map of it in <a href="#/lab">the Fringe counter in The Lab</a>.
      </p>
    );
  }
  return event.kind === "fire" ? (
    <PairSection view={pair} point={point} firstReport={new Date(event.reports[0].at)} boxText={box}
      onAsk={() => onAsk(true)} onFly={onFly} onMoment={onMoment} onMode={onPairMode} />
  ) : (
    <SceneSection view={scene} point={point} boxText={box} onAsk={() => onAsk(true)} onFly={onFly} onMoment={onMoment} onMode={onSceneMode} />
  );
}

/** The event card's picture section. Memoised: the card re-renders with every clock tick, this only when its own
 * pictures, event or handlers change. */
export const EventPicture = memo(function EventPicture(props: Props) {
  const { event, asked, onAsk, scene } = props;
  return (
    <PictureRegion title={PICTURE_TITLE[event.kind]} offered={OFFERED[event.kind]} asked={asked} sends={sends(scene.wide)} onStop={() => onAsk(false)}>
      <Offer {...props} />
    </PictureRegion>
  );
});
