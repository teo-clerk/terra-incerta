// The live Sentinel-2 picture of the open place, from the moment the visitor asks until the card closes or a place
// outside the searched box opens: find the scene, then lay it on the globe as an imagery layer that streams as the
// camera needs it, in the view asked for (true colour, vegetation, infrared). Changing view keeps the bytes and
// workers of the session; the old view stays on screen until the new one has loaded. The layer hides while the
// clock is before the moment the picture was taken, as events do.

import type { CesiumWidget } from "@cesium/engine";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { missingAssets, MODE_ORDER, type Mode } from "./bands";
import { Broker, BudgetExceeded } from "./broker";
import { budgetFor, deviceHints } from "./budget";
import { findScene, type Found } from "./find";
import { defaultPoolSize, makeWorker, RenderPool } from "./pool";
import { sceneProvider } from "./provider";
import { boxKey, clearShown, CREDIT, startLater, VISIT, visitSpentText, FAILING_AFTER, followClock, hiddenAt, keepOnTop, message, NO_PROGRESS, nothingShown, pictureLayer,
  progressPublisher, useGroundClear, viewSwapper, type SceneProgress, type Shown } from "./session";
import { ASSET_PREFIX, BOX_KM, regionParts, WIDE_KM, type Region, type Scene } from "./stac";
import { SceneTiles, TileStats } from "./tiles";
import { readingText } from "./words";

export type { SceneProgress } from "./session";

export type SceneState =
  | { kind: "idle" }
  | { kind: "searching" }
  | { kind: "none"; region: Region; screened: number; listed: number }
  | { kind: "error"; message: string }
  | { kind: "ready"; found: Found; screened: number; listed: number };

export interface SceneView {
  state: SceneState;
  progress: SceneProgress;
  /** The clock is before the picture was taken, so it is not drawn. */
  hidden: boolean;
  /** The view on the globe: the one asked for, or true colour where the scene lacks its files. */
  mode: Mode;
  /** The view the visitor (or a place worth a look) asked for, which this scene may lack the bands for. */
  askedMode: Mode;
  /** The views this scene has the files for. */
  modes: readonly Mode[];
  /** Search again after an error. */
  retry: () => void;
  /** The value at a point in one view, in words, from bytes already read (never fetches); null where nothing has
   * been read. */
  probe: (lat: number, lon: number, mode: Mode) => Promise<string | null>;
  /** For the test hook: the tiles' measured timings. */
  stats: () => TileStats | null;
  /** The wider view: a box three times across (60 km) for this place, searched afresh. */
  wide: boolean;
  setWide: (on: boolean) => void;
}

const IDLE: SceneState = { kind: "idle" };
const SEARCHING: SceneState = { kind: "searching" };
const TRUE_ONLY: readonly Mode[] = ["true"];

/** The views every scene of the picture has the files for (tiles of one pass have the same files). */
export const modesOf = (scenes: readonly Scene[]): Mode[] => MODE_ORDER.filter((m) => scenes.every((s) => missingAssets(s, m).length === 0));
const usable = (scenes: readonly Scene[], asked: Mode): Mode => (modesOf(scenes).includes(asked) ? asked : "true");

/** One SceneTiles per scene drawn, the one covering most first. */
type Live = Shown & { tiles: SceneTiles[] };
const emptyLive = (): Live => ({ ...nothingShown(), tiles: [] });

/** The tiles' timings and counts together, for the test hook: a snapshot, read only. */
function joinedStats(list: readonly SceneTiles[]): TileStats | null {
  if (list.length === 0) return null;
  if (list.length === 1) return list[0].stats;
  const out = new TileStats();
  for (const { stats } of list) {
    out.tiles += stats.tiles;
    out.empty += stats.empty;
    out.finestM = finer(out.finestM, stats.finestM);
    out.inflateMs = [...out.inflateMs, ...stats.inflateMs].slice(-TileStats.KEEP);
    out.drawMs = [...out.drawMs, ...stats.drawMs].slice(-TileStats.KEEP);
    // Scenes never share files, so their counts add.
    out.inflations += stats.inflations;
    out.fileTiles += stats.fileTiles;
  }
  return out;
}

const finer = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.min(a, b));

/** What the meter reads, a few times a second while tiles stream: counts only, no timings copied. */
const tally = (live: Live) => (live.tiles.length === 0 ? null : {
  files: live.tiles.flatMap((t) => t.files()),
  tiles: live.tiles.reduce((n, t) => n + t.stats.tiles, 0),
  finestM: live.tiles.reduce<number | null>((m, t) => finer(m, t.stats.finestM), null),
});
type Report = { state: (s: SceneState) => void; progress: (f: (p: SceneProgress) => SceneProgress) => void };

/** Puts the found picture on the globe in the view asked for, one layer per scene with the one covering most on top
 * (each is see-through where it has no pixels, so the next shows there); returns the pool and swapper to stop with
 * the session. */
function layScene(viewer: CesiumWidget, found: Found, broker: Broker, live: Live, decodedBytes: number,
  clockNow: () => number, onTile: () => void, onTileError: (e: unknown) => void, mode: Mode) {
  const pool = new RenderPool(defaultPoolSize(), makeWorker, decodedBytes);
  try {
    const tiles = found.scenes.map((scene) => new SceneTiles(scene, found.region, broker, pool, onTile));
    live.tiles = tiles;
    // Bottom first: the layer added last is drawn on top.
    const parts = regionParts(found.region);
    const swapper = viewSwapper(viewer, live, (m) => [...tiles].reverse().flatMap((t) => parts
      .map((part) => pictureLayer(sceneProvider(t, m, CREDIT, onTileError, part), t.scene.taken.getTime(), clockNow()))));
    live.show = swapper.show;
    swapper.show(usable(found.scenes, mode));
    return { pool, swapper };
  } catch (e) {
    // The session never learns of a pool it was not handed: close it here.
    pool.close();
    throw e;
  }
}

/** One search and its layer, from start to cleanup. */
function startSession(viewer: CesiumWidget, at: { lat: number; lon: number }, sizeKm: number, report: Report, live: Live,
  clockNow: () => number, modeNow: () => Mode): () => void {
  const budget = budgetFor(deviceHints());
  const allowed = VISIT.next(budget.bytes);
  if (!allowed) {
    report.state({ kind: "error", message: visitSpentText(VISIT.read) });
    return () => {};
  }
  const broker = new Broker({ budget: allowed, allowedPrefix: ASSET_PREFIX });
  const progress = progressPublisher(report.progress, () => tally(live));
  let laid: ReturnType<typeof layScene> | null = null;
  let stopped = false, errors = 0;
  const stopBytes = broker.onProgress((s) => progress.publish(s));
  const onTileError = (e: unknown) => {
    if (stopped) return;
    if (e instanceof BudgetExceeded) progress.publish({ budgetHit: true });
    else if (++errors === FAILING_AFTER) progress.publish({ failing: true });
  };
  const stopRaise = keepOnTop(viewer, live);
  report.progress(() => ({ ...NO_PROGRESS, budget: allowed }));
  findScene(at.lat, at.lon, new Date(), broker, { signal: broker.signal }, sizeKm)
    .then((result) => {
      if (stopped) return;
      if (result.kind === "none") {
        report.state({ kind: "none", region: result.region, screened: result.screened, listed: result.listed });
        return;
      }
      laid = layScene(viewer, result.found, broker, live, budget.decoded, clockNow, () => progress.publish(), onTileError, modeNow());
      report.state({ kind: "ready", found: result.found, screened: result.screened, listed: result.listed });
    })
    .catch((e: unknown) => { if (!stopped) report.state({ kind: "error", message: message(e) }); });
  return () => {
    stopped = true;
    VISIT.spend(broker.stats().bytes);
    progress.stop();
    stopBytes();
    stopRaise();
    broker.abort();
    laid?.swapper.stop();
    laid?.pool.close();
    clearShown(viewer, live);
    live.tiles = [];
  };
}

type Run = { session: string; state: SceneState; progress: SceneProgress };
type Refs = { point: { lat: number; lon: number } | null; clock: number; mode: Mode; sizeKm: number };

/** The session's search and layer, restarted whenever the session key changes (after a short pause). */
function useSceneRun(viewer: CesiumWidget | null, session: string | null, refs: React.RefObject<Refs>, live: Live): Run | null {
  const [run, setRun] = useState<Run | null>(null);
  useEffect(() => {
    const at = refs.current.point;
    if (!viewer || !session || !at) return;
    setRun({ session, state: SEARCHING, progress: NO_PROGRESS });
    // Updates from a session that has been replaced are dropped.
    const update = (f: (r: Run) => Run) => setRun((prev) => (prev?.session === session ? f(prev) : prev));
    return startLater(() => startSession(viewer, at, refs.current.sizeKm, {
      state: (state) => update((r) => ({ ...r, state })),
      progress: (f) => update((r) => {
        const p = f(r.progress);
        return p === r.progress ? r : { ...r, progress: p };
      }),
    }, live, () => refs.current.clock, () => refs.current.mode));
  }, [viewer, session, refs, live]);
  // The render after a place change still holds the last session's state: it is not shown.
  return run && run.session === session ? run : null;
}

export function useScene(viewer: CesiumWidget | null, point: { lat: number; lon: number } | null, asked: boolean, clockMs: number, askedMode: Mode): SceneView {
  const [attempt, setAttempt] = useState(0);
  const [live] = useState<Live>(emptyLive);
  const lat = point?.lat ?? null, lon = point?.lon ?? null;
  // Worked out once per place, not on every clock tick.
  const box = useMemo(() => (lat !== null && lon !== null ? boxKey(lat, lon) : null), [lat, lon]);
  // The wider view lasts while its place stays open and asked for: another place, or "Stop sending places", ends it,
  // so coming back, or asking again, sends the 20 km box the consent text names. Reset while rendering, so no render
  // ever starts a session at the old size.
  const [wideAt, setWideAt] = useState<string | null>(null);
  const [openBox, setOpenBox] = useState(box);
  if (openBox !== box || (!asked && wideAt !== null)) {
    setOpenBox(box);
    setWideAt(null);
  }
  const wide = asked && box !== null && openBox === box && wideAt === box;
  const sizeKm = wide ? WIDE_KM : BOX_KM;
  const refs = useRef<Refs>({ point, clock: clockMs, mode: askedMode, sizeKm });
  // Declared before the session effect, so it sees this render's point, clock, view and box size.
  useEffect(() => { refs.current = { point, clock: clockMs, mode: askedMode, sizeKm }; });
  const session = viewer && asked && box ? `${box}|${sizeKm}#${attempt}` : null;
  const current = useSceneRun(viewer, session, refs, live);

  const state = current?.state ?? (session ? SEARCHING : IDLE);
  const progress = current?.progress ?? NO_PROGRESS;
  const found = state.kind === "ready" ? state.found : null;
  const taken = found ? found.scene.taken.getTime() : null;
  const hidden = taken !== null && hiddenAt(clockMs, taken);
  const modes = useMemo(() => (found ? modesOf(found.scenes) : TRUE_ONLY), [found]);
  const mode = found ? usable(found.scenes, askedMode) : askedMode;

  useEffect(() => {
    if (found && live.show && live.mode !== mode) live.show(mode);
  }, [found, mode, live]);
  // The views being replaced follow the clock too, or a hidden picture would linger while the new view waits.
  useEffect(() => { followClock(live, clockMs); }, [clockMs, state, mode, live]);
  useGroundClear(viewer, !!found && !hidden);

  const retry = useCallback(() => setAttempt((a) => a + 1), []);
  const setWide = useCallback((on: boolean) => setWideAt(on ? box : null), [box]);
  const stats = useCallback(() => joinedStats(live.tiles), [live]);
  const probe = useCallback(async (lat2: number, lon2: number, m: Mode) => {
    // The scene drawn on top there: the first, in drawing order, whose mask has pixels at the point.
    for (const tiles of live.tiles) {
      const reading = await tiles.probe(lat2, lon2, m);
      const scl = reading?.values.scl?.[0];
      if (reading && scl !== undefined && scl !== (reading.nodata.scl ?? 0)) return readingText(m, reading, tiles.scene.assets);
    }
    return null;
  }, [live]);
  return useMemo(() => ({ state, progress, hidden, mode, askedMode, modes, retry, probe, stats, wide, setWide }),
    [state, progress, hidden, mode, askedMode, modes, retry, probe, stats, wide, setWide]);
}

/** What a reading needs of a session: a point's one scene or a fire's two. */
export type ReadableView = Pick<SceneView, "mode" | "probe"> & { state: { kind: string }; progress: { tiles: number } };

/** The value at a point, read again as tiles arrive; the last reading for the same point and view is kept
 * meanwhile, so the line does not blink. */
export function useSceneReading(view: ReadableView, point: { lat: number; lon: number } | null): string | null {
  const [got, setGot] = useState<{ at: string; text: string | null } | null>(null);
  const ready = view.state.kind === "ready";
  const lat = point?.lat ?? null, lon = point?.lon ?? null;
  const at = ready && lat !== null && lon !== null ? `${lat.toFixed(6)},${lon.toFixed(6)}|${view.mode}` : null;
  const { probe, mode, progress: { tiles } } = view;
  useEffect(() => {
    if (!at || lat === null || lon === null) return;
    let alive = true;
    probe(lat, lon, mode).then((text) => { if (alive) setGot({ at, text }); }, () => { if (alive) setGot({ at, text: null }); });
    return () => { alive = false; };
  }, [at, lat, lon, mode, probe, tiles]);
  return got && got.at === at ? got.text : null;
}
