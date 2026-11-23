// The globe page's air (fusion phase 7, stage 4): the still picture of aircraft and the interference map, both from
// one scheduled scan whose files are this site's, so a link to an aircraft or a cell turns its family on. Their
// switches, cards, plates and spans, kept here so the page itself stays one screen of wiring.

import { useCallback, useState, type ReactNode } from "react";
import type { CesiumWidget } from "@cesium/engine";
import { useAircraft, type AircraftView } from "../aircraft/useAircraft";
import type { FamilySpan } from "../feeds/spans";
import { useGnss, type GnssView } from "../gnss/useGnss";
import type { Place } from "../place/PlaceFinder";
import type { Selection } from "./selection";

type Options = {
  link: Selection | null;
  current: Selection | undefined | null;
  atMs: number;
  onOpenLayers: () => void;
  cardToFront: () => void;
  openSelection: (sel: Selection) => void;
  openPoint: (p: Place) => void;
  nameOf: (lat: number, lon: number) => string;
  onBack: (() => void) | null;
  onClose: () => void;
};

export interface Air {
  aircraft: AircraftView;
  gnss: GnssView;
  /** The Layers drawer's rows. */
  rows: {
    aircraft: { on: boolean; state: AircraftView["state"]; onToggle: (on: boolean) => void; onRetry: () => void };
    gnss: { on: boolean; state: GnssView["state"]; onToggle: (on: boolean) => void; onRetry: () => void };
  };
  openCell: (id: string, at: { lat: number; lon: number }) => void;
  cards: ReactNode;
  plates: ReactNode;
  spans: FamilySpan[];
}

export function useAir(viewer: CesiumWidget | null, o: Options): Air {
  const { link, current, atMs, onOpenLayers, cardToFront, openSelection, openPoint, nameOf, onBack, onClose } = o;
  const [aircraftOn, setAircraftOn] = useState(() => link?.kind === "aircraft");
  const [gnssOn, setGnssOn] = useState(() => link?.kind === "cell");
  const openPlane = useCallback((id: string) => { cardToFront(); openSelection({ kind: "aircraft", id }); }, [cardToFront, openSelection]);
  const openCell = useCallback((id: string, at: { lat: number; lon: number }) => { cardToFront(); openSelection({ kind: "cell", id, at }); }, [cardToFront, openSelection]);
  const onPlace = useCallback((lat: number, lon: number) => openPoint({ lat, lon, name: nameOf(lat, lon) }), [openPoint, nameOf]);
  const turnAircraftOn = useCallback(() => setAircraftOn(true), []);
  const turnGnssOn = useCallback(() => setGnssOn(true), []);
  const aircraft = useAircraft(viewer, { on: aircraftOn, atMs, onOpenLayers, selected: current?.kind === "aircraft" ? current.id : null,
    open: openPlane, onTurnOn: turnAircraftOn, onBack, onClose });
  const gnss = useGnss(viewer, { on: gnssOn, atMs, onOpenLayers, selected: current?.kind === "cell" ? current : null, onPlace,
    onTurnOn: turnGnssOn, onBack, onClose });
  return {
    aircraft, gnss, openCell,
    rows: {
      aircraft: { on: aircraftOn, state: aircraft.state, onToggle: setAircraftOn, onRetry: aircraft.retry },
      gnss: { on: gnssOn, state: gnss.state, onToggle: setGnssOn, onRetry: gnss.retry },
    },
    cards: <>{aircraft.card}{gnss.card}</>,
    plates: <>{aircraft.plate}{gnss.plate}</>,
    spans: [aircraft.span, gnss.span].filter((s): s is FamilySpan => s !== null),
  };
}
