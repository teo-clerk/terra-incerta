// A selected ship's card with what it needs (fusion phase 7, stage 2), in the ships' chunk so none of it is in the
// landing page's script: its name and type asked of Digitraffic once when the card opens (behind the same switch, and
// kept for the visit), "Follow it", and the card in each state: ships off (a link opened before the switch),
// Digitraffic not yet answered, or the ship itself.

import { useCallback, useEffect, useRef, useState } from "react";
import type { CesiumWidget } from "@cesium/engine";
import type { Fleet } from "./ais";
import { followShip, type ShipFollow } from "./follow";
import type { ShipLayer } from "./layer";
import { shipMarkAt } from "./marks";
import { ShipCard, ShipsOffCard, type VesselLoad } from "./ShipCard";
import { fetchVessel, type Vessel } from "./vessel";

type Props = {
  viewer: CesiumWidget | null;
  mmsi: number;
  on: boolean;
  /** The fleet once Digitraffic has answered; null before. */
  fleet: Fleet | null;
  layer: ShipLayer | null;
  atMs: number;
  nowMs: number;
  onTurnOn: () => void;
  /** Given what stops the follow while there is one (a story's start stops it), and null when it ends. */
  onFollowing: (stop: (() => void) | null) => void;
  onBack: (() => void) | null;
  onClose: () => void;
};

const LOADING: VesselLoad = { state: "loading" };
/** What Digitraffic said of each ship asked about this visit, so a card opened again asks nothing. */
const known = new Map<number, Vessel | null>();
/** A ship whose details failed is not asked again for this long, however often its card is opened. */
const FAILED_FOR_MS = 60_000;
const failedAt = new Map<number, number>();

function useVessel(on: boolean, mmsi: number): VesselLoad {
  const [answer, setAnswer] = useState<{ mmsi: number; load: VesselLoad } | null>(null);
  useEffect(() => {
    if (!on) return;
    if (known.has(mmsi)) {
      setAnswer({ mmsi, load: { state: "ready", vessel: known.get(mmsi) ?? null } });
      return;
    }
    if (Date.now() - (failedAt.get(mmsi) ?? Number.NEGATIVE_INFINITY) < FAILED_FOR_MS) {
      setAnswer({ mmsi, load: { state: "failed" } });
      return;
    }
    const asking = new AbortController();
    setAnswer({ mmsi, load: LOADING });
    fetchVessel(mmsi, asking.signal).then((vessel) => {
      known.set(mmsi, vessel);
      if (!asking.signal.aborted) setAnswer({ mmsi, load: { state: "ready", vessel } });
    }, () => {
      if (asking.signal.aborted) return;
      failedAt.set(mmsi, Date.now());
      setAnswer({ mmsi, load: { state: "failed" } });
    });
    return () => asking.abort();
  }, [on, mmsi]);
  return answer && answer.mmsi === mmsi ? answer.load : LOADING;
}

/** "Follow it": the follow ends with the card, with the switch, and with the layer it reads the ship's place from. */
function useShipFollow(viewer: CesiumWidget | null, mmsi: number, on: boolean, fleet: Fleet | null, layer: ShipLayer | null,
  onFollowing: (stop: (() => void) | null) => void) {
  const fleetRef = useRef(fleet);
  useEffect(() => { fleetRef.current = fleet; }, [fleet]);
  const following = useRef<ShipFollow | null>(null);
  const [isFollowing, setFollowing] = useState(false);
  /** Why the last follow ended by itself, said on the card; null while following or after the visitor's own press. */
  const [ended, setEnded] = useState<"not-drawn" | "let-go" | null>(null);
  const stop = useCallback(() => {
    following.current?.stop();
    following.current = null;
    setFollowing(false);
    onFollowing(null);
  }, [onFollowing]);
  const lost = useCallback((why: "not-drawn" | "let-go") => { stop(); setEnded(why); }, [stop]);
  const start = useCallback(() => {
    if (!viewer || viewer.isDestroyed() || !layer) return;
    following.current?.stop();
    following.current = followShip(viewer, mmsi, { ship: () => fleetRef.current?.get(mmsi) ?? null, mark: () => layer.markOf(mmsi) }, { lost });
    setFollowing(true);
    setEnded(null);
    onFollowing(stop);
  }, [viewer, mmsi, layer, lost, stop, onFollowing]);
  const press = useCallback(() => { stop(); setEnded(null); }, [stop]);
  useEffect(() => { if (isFollowing && (!on || !layer)) stop(); }, [isFollowing, on, layer, stop]);
  // A new ship or a new globe ends the follow (the card's state with it), and so does the card closing.
  useEffect(() => () => {
    if (!following.current) return;
    following.current.stop();
    following.current = null;
    setFollowing(false);
    onFollowing(null);
  }, [viewer, mmsi, onFollowing]);
  return { isFollowing, ended, start, stop: press };
}

export function ShipCardPanel({ viewer, mmsi, on, fleet, layer, atMs, nowMs, onTurnOn, onFollowing, onBack, onClose }: Props) {
  const vessel = useVessel(on, mmsi);
  const follow = useShipFollow(viewer, mmsi, on, fleet, layer, onFollowing);
  if (!on) return <ShipsOffCard mmsi={mmsi} onTurnOn={onTurnOn} onBack={onBack} onClose={onClose} />;
  const ship = fleet === null ? undefined : fleet.get(mmsi) ?? null;
  const mark = ship ? shipMarkAt(ship, atMs, nowMs) : null;
  return (
    <ShipCard mmsi={mmsi} ship={ship} mark={mark} vessel={vessel} following={follow.isFollowing} followEnded={follow.ended} now={new Date(nowMs)}
      onFollow={(want) => (want ? follow.start() : follow.stop())} onBack={onBack} onClose={onClose} />
  );
}
