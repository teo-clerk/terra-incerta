// Whichever card is open: a satellite's, a live event's or a point's. Each is keyed by what it shows, so moving from one place
// to another starts a fresh card (no photo or open section carried over from the last one).

import { useMemo, type ReactNode } from "react";
import { EventCard } from "../events/EventCard";
import { EventPicture } from "../events/EventPicture";
import type { EarthEvent } from "../events/types";
import type { Departure } from "../fieldguide/departures";
import { missionFor } from "../fieldguide/missions";
import { SatelliteCard } from "../fieldguide/SatelliteCard";
import type { SatelliteRecord } from "../lib/types";
import type { Elevation } from "../place/elevation";
import type { Place } from "../place/PlaceFinder";
import { PointCard, type OverlayHere } from "../place/PointCard";
import { describePoint, type PlaceIndex } from "../place/search";
import { sightById, type Sight } from "../place/sights";
import type { Tracked } from "../satellites/orbit";
import type { PairView } from "../sentinel2/usePair";
import type { SceneView } from "../sentinel2/useScene";
import type { Fleet } from "./useFleet";
import type { Mode } from "../sentinel2/bands";

type Common = {
  now: Date;
  rows: Departure[];
  fleet: Fleet;
  places: PlaceIndex | null;
  onBack: (() => void) | null;
  onClose: () => void;
};

type SatelliteSlot = Common & {
  record: SatelliteRecord;
  t: Tracked | null;
  placeName: string;
  riding: boolean;
  enabled: Record<string, boolean>;
  onRide: (on: boolean) => void;
  /** While riding: opens the point card at the ground beneath (offered for Sentinel-2, whose pictures this site reads). */
  onBeneath: () => void;
  onOrbit: (() => void) | null;
  onLayers: (ids: string[], on: boolean) => void;
};

export function SatelliteSlot({ record, t, now, rows, fleet, places, placeName, riding, enabled, onRide, onBeneath, onOrbit, onLayers, onBack, onClose }: SatelliteSlot) {
  const mission = missionFor(record);
  const sees = mission?.seesLayers ?? [];
  const own = useMemo(() => rows.filter((r) => r.key === String(record.norad)), [rows, record.norad]);
  return (
    <SatelliteCard key={record.norad} t={t} record={record} now={now} errorModel={fleet.errorModel} rows={own} issued={fleet.issued}
      placeName={placeName} places={places} riding={riding} seeing={sees.length > 0 && sees.every((id) => enabled[id])}
      onRide={onRide} onBeneath={mission?.key === "Sentinel-2" ? onBeneath : null} onOrbit={onOrbit} onSee={onLayers} onBack={onBack} onClose={onClose} />
  );
}

type EventSlot = Common & {
  event: EarthEvent;
  /** What the phase 4 families add to this event (a mapped perimeter, detections, a forecast), after the pictures. */
  evidence?: ReactNode;
  seeText: string;
  onSee: () => void;
  onSatellite: (norad: number) => void;
  pair: PairView;
  scene: SceneView;
  sceneAsked: boolean;
  onSceneAsk: (on: boolean) => void;
  onSceneFly: () => void;
  onSceneMoment: () => void;
  onSceneMode: (mode: Mode) => void;
  onPairMode: (mode: Mode) => void;
};

export function EventSlot({ event, evidence, now, rows, fleet, seeText, onSee, onSatellite, onBack, onClose, pair, scene, sceneAsked, onSceneAsk, onSceneFly, onSceneMoment, onSceneMode, onPairMode }: EventSlot) {
  const picture = (
    <EventPicture event={event} pair={pair} scene={scene} asked={sceneAsked} onAsk={onSceneAsk} onFly={onSceneFly} onMoment={onSceneMoment}
      onSceneMode={onSceneMode} onPairMode={onPairMode} />
  );
  return (
    <EventCard key={event.id} event={event} now={now} rows={rows} issued={fleet.issued} seeText={seeText}
      onSee={onSee} picture={picture} evidence={evidence} onSatellite={onSatellite} onBack={onBack} onClose={onClose} />
  );
}

type PointSlot = Common & {
  place: Place;
  elevation: Elevation;
  overlay: OverlayHere | null;
  scene: SceneView;
  sceneAsked: boolean;
  onSceneAsk: (on: boolean) => void;
  onSceneFly: () => void;
  onSceneMoment: () => void;
  onSceneMode: (mode: Mode) => void;
  onSatellite: (norad: number) => void;
  onSight: (s: Sight) => void;
  /** "What is watching this place?" (watching/WatchingSection.tsx), after the next passes. */
  watching?: ReactNode;
};

export function PointSlot({ place, elevation, overlay, now, rows, fleet, places, scene, sceneAsked, onSceneAsk, onSceneFly, onSceneMoment, onSceneMode, onSatellite, onSight, watching, onBack, onClose }: PointSlot) {
  const described = useMemo(() => describePoint(places, place.lat, place.lon), [places, place.lat, place.lon]);
  // The nearest town, unless the title already names it ("Near Rome" says it for Rome).
  const sub = !described.sub || described.title.includes(place.name) || !/^Near | from /.test(described.title) ? described.sub : `${described.title}, ${described.sub}`;
  return (
    <PointCard key={`${place.lat},${place.lon}`} place={place} sight={place.sight ? sightById(place.sight) ?? null : null} title={place.name} sub={sub} elevation={elevation} overlay={overlay} rows={rows} issued={fleet.issued}
      now={now} scene={scene} sceneAsked={sceneAsked} onSceneAsk={onSceneAsk} onSceneFly={onSceneFly} onSceneMoment={onSceneMoment} onSceneMode={onSceneMode} onSatellite={onSatellite} onSight={onSight} watching={watching} onBack={onBack} onClose={onClose} />
  );
}
