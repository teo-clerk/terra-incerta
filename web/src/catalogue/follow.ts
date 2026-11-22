// Following a crewed station with its model (fusion phase 3, stage 6): the camera follows a stand-in entity at the
// station's SGP4 place from a few hundred metres, beside the station's model at true scale, turned along its velocity.
// A model is fetched on its station's first follow only, from this site. The ISS model is NASA's (no endorsement
// implied), reduced by God's Eye View; the Tiangong model is God's Eye View's own (THIRD_PARTY_NOTICES.md). Neither is
// ever used in a promotional image such as og.png.

import { Cartesian3, Color, FixedFrameTransforms, JulianDate, Matrix3, Matrix4 } from "@cesium/core";
import { CallbackPositionProperty, CallbackProperty, Model, ReferenceFrame, type CesiumWidget, type Entity } from "@cesium/engine";
import { eciToEcf, gstime, propagate, type SatRec } from "satellite.js";
import { governorOf } from "../globe/renderGovernor";

export interface StationModel {
  file: string;
  /** The file's size, said before it is fetched. */
  megabytes: number;
  /** Where the camera starts: behind the station along its path and above it (m), a few times its size. */
  viewFrom: Cartesian3;
  /** Said under the model while following. */
  credit: string;
}

/** The stations with a model, by catalogue number. */
export const STATION_MODELS: Readonly<Record<number, StationModel>> = {
  25544: {
    file: "models/iss.glb", megabytes: 3.0, viewFrom: new Cartesian3(-380, 0, 160),
    credit: "Model: NASA/JSC Integrated Graphics, Operations, and Analysis Laboratory, “International Space Station (ISS) (D) (IGOAL)”, reduced by God’s Eye View; no endorsement by NASA is implied.",
  },
  48274: {
    file: "models/tiangong.glb", megabytes: 0.4, viewFrom: new Cartesian3(-190, 0, 80),
    credit: "Model: God’s Eye View’s own model of Tiangong, built from published dimensions (MIT).",
  },
};

const OWNER = "follow-station";
/** The stand-in's dot while the model loads (Cesium follows only an entity it draws, so it stays, unseen, after). */
const LOADING_DOT = Color.WHITE;

/** The station's Earth-fixed place (m) at ``date`` from SGP4, and, when asked, the direction it flies in: its inertial
 * velocity in Earth-fixed axes, as Cesium's VVLH follow frame takes it, so the model and the camera agree. */
function stateAt(satrec: SatRec, date: Date, place: Cartesian3, heading?: Cartesian3): Cartesian3 | undefined {
  let pv: ReturnType<typeof propagate>;
  try { pv = propagate(satrec, date); } catch { return undefined; }
  if (!pv || typeof pv.position === "boolean" || typeof pv.velocity === "boolean") return undefined;
  const gmst = gstime(date);
  const f = eciToEcf(pv.position, gmst);
  if (heading) {
    const v = eciToEcf(pv.velocity, gmst);
    Cartesian3.fromElements(v.x, v.y, v.z, heading);
  }
  return Cartesian3.fromElements(f.x * 1000, f.y * 1000, f.z * 1000, place);
}

export interface Following {
  /** The model has loaded and is drawn. */
  ready: () => boolean;
  stop: () => void;
}

/** Each follow holds the render governor under its own name, so a late answer for an earlier one cannot let go of
 * a newer one's hold. */
let followCount = 0;

/** Starts following the station: the camera tracks a stand-in entity (only a dot while the model loads) and the model
 * is a primitive placed each drawn frame at the same place, its nose along the velocity and its top away from the
 * Earth (the models' frame: glTF +Z forward, +Y zenith, which Cesium turns to x forward, z up). ``on.lost`` is called
 * if Cesium lets go by itself (a double click elsewhere) or SGP4 can no longer place the station. */
export function followStation(viewer: CesiumWidget, norad: number, satrec: SatRec, on: { ready: () => void; failed: () => void; lost: () => void }): Following | null {
  const station = STATION_MODELS[norad];
  if (!station) return null;
  const { scene, clock } = viewer;
  const owner = `${OWNER}-${++followCount}`;
  // One SGP4 run per clock time, shared by the stand-in (asked by the follow and the dot) and the model.
  let cachedMs = Number.NaN;
  let placed = false;
  const here = new Cartesian3(), heading = new Cartesian3();
  const stateFor = (date: Date): boolean => {
    const ms = date.getTime();
    if (ms !== cachedMs) { cachedMs = ms; placed = stateAt(satrec, date, here, heading) !== undefined; }
    return placed;
  };
  const position = new CallbackPositionProperty((time, result) =>
    (stateFor(time ? JulianDate.toDate(time) : JulianDate.toDate(clock.currentTime)) ? Cartesian3.clone(here, result) : undefined), false, ReferenceFrame.FIXED);
  let model: Model | null = null;
  let stopped = false;
  let lostSoon = false;
  const dot = new CallbackProperty(() => (model?.ready ? Color.TRANSPARENT : LOADING_DOT), false);
  const entity: Entity = viewer.entities.add({ id: `follow-${norad}`, position, viewFrom: station.viewFrom, point: { pixelSize: 5, color: dot } });
  // A flight still under way (opening the card flies to the object) would end far off and leave the follow there.
  viewer.camera.cancelFlight();
  viewer.trackedEntity = entity;
  const governor = governorOf(viewer);
  // The model loads over frames that must be drawn, even with the clock paused: held until it is ready.
  governor?.hold(owner, true);
  const release = () => governor?.hold(owner, false);
  const turn = new Matrix3();
  void Model.fromGltfAsync({ url: new URL(station.file, document.baseURI).toString(), minimumPixelSize: 0 }).then((m) => {
    if (stopped || viewer.isDestroyed()) { m.destroy(); return; }
    model = scene.primitives.add(m) as Model;
    model.readyEvent.addEventListener(() => { release(); if (!stopped) on.ready(); });
    model.errorEvent.addEventListener((error: unknown) => { release(); window.reportError(error); if (!stopped) on.failed(); });
  }).catch((error: unknown) => { release(); window.reportError(error); if (!stopped) on.failed(); });
  const stopPlace = scene.preRender.addEventListener(() => {
    const ok = stateFor(JulianDate.toDate(clock.currentTime));
    // SGP4 gave up on the station (decayed elements): nothing can be followed, and the frozen view would say so to no one.
    if (!ok && !lostSoon) { lostSoon = true; setTimeout(() => { if (!stopped) on.lost(); }, 0); }
    if (!model) return;
    model.show = ok;
    if (ok) model.modelMatrix = Matrix4.fromRotationTranslation(FixedFrameTransforms.rotationMatrixFromPositionVelocity(here, heading, undefined, turn), here, model.modelMatrix);
  });
  const stopLost = viewer.trackedEntityChanged.addEventListener(() => { if (viewer.trackedEntity !== entity) on.lost(); });
  return {
    ready: () => model?.ready ?? false,
    stop: () => {
      if (stopped) return;
      stopped = true;
      stopLost();
      stopPlace();
      release();
      if (viewer.isDestroyed()) return;
      if (viewer.trackedEntity === entity) viewer.trackedEntity = undefined;
      viewer.entities.remove(entity);
      if (model) scene.primitives.remove(model);
    },
  };
}
