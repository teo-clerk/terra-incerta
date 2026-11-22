// A fire's two live Sentinel-2 pictures, from the moment the visitor asks on its card until the card closes: the
// newest clear picture since its first report and one from before it on the same tile, laid side by side on the
// globe (before left of the divider, after right of it), or the burn severity between them. The burned area is
// counted once, the first time severity is shown. Each picture hides while the clock is before it was taken.

import { SplitDirection, type CesiumWidget } from "@cesium/engine";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { missingAssets, PAIR_MODE_ORDER, type Mode } from "./bands";
import { Broker, BudgetExceeded } from "./broker";
import { budgetFor, deviceHints } from "./budget";
import { measureBurn, type BurnArea } from "./burnArea";
import { findPair, type Found } from "./find";
import { defaultPoolSize, makeWorker, RenderPool } from "./pool";
import { sceneProvider } from "./provider";
import { boxKey, clearShown, CREDIT, startLater, VISIT, visitSpentText, FAILING_AFTER, followClock, hiddenAt, keepOnTop, message, NO_PROGRESS, nothingShown, pictureLayer,
  progressPublisher, useGroundClear, viewSwapper, type SceneProgress, type Shown } from "./session";
import { regionAreaKm2 } from "./severity";
import { dividerMoved } from "./split";
import { ASSET_PREFIX, regionParts, type Region } from "./stac";
import { SceneTiles, type TileStats } from "./tiles";
import { readingText } from "./words";

export type PairState =
  | { kind: "idle" }
  | { kind: "searching" }
  | { kind: "none"; region: Region; missing: "before" | "after"; screened: number; listed: { before: number; after: number } }
  | { kind: "error"; message: string }
  | { kind: "ready"; before: Found; after: Found; region: Region };

export type BurnState =
  | { kind: "idle" }
  | { kind: "measuring" }
  | { kind: "done"; area: BurnArea; regionKm2: number }
  | { kind: "error"; message: string };

/** A fire as its pictures are looked for: its last reported place and when it was first reported. */
export interface FireTarget {
  id: string;
  lat: number;
  lon: number;
  firstReport: number;
}

export interface PairView {
  state: PairState;
  progress: SceneProgress;
  /** The view on the globe: the one asked for, or true colour where either scene lacks its files. */
  mode: Mode;
  /** The view the visitor asked for, which these pictures may lack the bands for. */
  askedMode: Mode;
  modes: readonly Mode[];
  /** Each picture is hidden while the clock is before the moment it was taken. */
  hidden: { before: boolean; after: boolean };
  burn: BurnState;
  /** Something of the view is on the globe (severity draws only the picture after, so it needs that one). */
  shown: boolean;
  retry: () => void;
  /** Count the burned area again after a failure (out of budget, say). */
  remeasure: () => void;
  /** Burn severity at a point, in words, from bytes already read (never fetches); null in the side-by-side views. */
  probe: (lat: number, lon: number, mode: Mode) => Promise<string | null>;
  stats: () => TileStats | null;
}

const IDLE: PairState = { kind: "idle" };
const SEARCHING: PairState = { kind: "searching" };
const NOT_MEASURED: BurnState = { kind: "idle" };
const TRUE_ONLY: readonly Mode[] = ["true"];

/** The views both pictures have the files for. */
export const pairModes = (before: Found, after: Found): Mode[] =>
  PAIR_MODE_ORDER.filter((m) => missingAssets(before.scene, m).length === 0 && missingAssets(after.scene, m).length === 0);

type Live = Shown & { before: SceneTiles | null; after: SceneTiles | null; measure: (() => void) | null };
const emptyLive = (): Live => ({ ...nothingShown(), before: null, after: null, measure: null });
type Report = { state: (s: PairState) => void; progress: (f: (p: SceneProgress) => SceneProgress) => void; burn: (b: BurnState) => void };
type Found2 = { before: Found; after: Found; region: Region };
type Hooks = { clockNow: () => number; onTile: () => void; onTileError: (e: unknown) => void; burn: (b: BurnState) => void; stopped: () => boolean };

/** Counts the burned area once; a failure (out of budget, say) leaves it to be asked for again. */
function burnMeasurer(live: Live, after: SceneTiles, before: SceneTiles, pool: RenderPool, region: Region, h: Hooks): () => void {
  const measure = () => {
    live.measure = null;
    h.burn({ kind: "measuring" });
    measureBurn(after, before, pool).then(
      (area) => { if (!h.stopped()) h.burn({ kind: "done", area, regionKm2: regionAreaKm2(region) }); },
      (e: unknown) => {
        if (h.stopped()) return;
        live.measure = measure;
        h.burn({ kind: "error", message: message(e) });
      });
  };
  return measure;
}

/** Both pictures on the globe in the view asked for; returns the pool and swapper to stop with the session. */
function layPair(viewer: CesiumWidget, found: Found2, broker: Broker, live: Live, decodedBytes: number, h: Hooks, mode: Mode) {
  const pool = new RenderPool(defaultPoolSize(), makeWorker, decodedBytes);
  try {
    const before = new SceneTiles(found.before.scene, found.region, broker, pool, h.onTile);
    const after = new SceneTiles(found.after.scene, found.region, broker, pool, h.onTile, 256, before);
    Object.assign(live, { before, after });
    const parts = regionParts(found.region);
    // One layer per side of the antimeridian for a box over it, each on the same side of the divider.
    const layers = (tiles: SceneTiles, m: Mode, side: SplitDirection) => parts.map((part) => {
      const il = pictureLayer(sceneProvider(tiles, m, CREDIT, h.onTileError, part), tiles.scene.taken.getTime(), h.clockNow());
      il.splitDirection = side;
      return il;
    });
    // The divider starts mid-globe before the two pictures are added, so the after one never covers it all.
    viewer.scene.splitPosition = 0.5;
    dividerMoved.delete(viewer);
    const swapper = viewSwapper(viewer, live, (m) => (m === "severity"
      ? layers(after, m, SplitDirection.NONE) : [...layers(before, m, SplitDirection.LEFT), ...layers(after, m, SplitDirection.RIGHT)]));
    live.show = swapper.show;
    live.measure = burnMeasurer(live, after, before, pool, found.region, h);
    swapper.show(mode);
    return { pool, swapper };
  } catch (e) {
    // The session never learns of a pool it was not handed: close it here.
    pool.close();
    throw e;
  }
}

const tally = (live: Live) => (live.before && live.after
  ? { files: [...live.before.files(), ...live.after.files()], tiles: live.before.stats.tiles + live.after.stats.tiles,
    finestM: [live.before.stats.finestM, live.after.stats.finestM].reduce<number | null>((m, v) => (v === null ? m : m === null ? v : Math.min(m, v)), null) }
  : null);

/** One search for the pair and its layers, from start to cleanup. */
function startPair(viewer: CesiumWidget, target: FireTarget, report: Report, live: Live, clockNow: () => number, modeNow: (found: Found2) => Mode): () => void {
  const budget = budgetFor(deviceHints());
  const allowed = VISIT.next(budget.bytes);
  if (!allowed) {
    report.state({ kind: "error", message: visitSpentText(VISIT.read) });
    return () => {};
  }
  const broker = new Broker({ budget: allowed, allowedPrefix: ASSET_PREFIX });
  const progress = progressPublisher(report.progress, () => tally(live));
  let laid: ReturnType<typeof layPair> | null = null;
  let stopped = false, errors = 0;
  const stopBytes = broker.onProgress((s) => progress.publish(s));
  const onTileError = (e: unknown) => {
    if (stopped) return;
    if (e instanceof BudgetExceeded) progress.publish({ budgetHit: true });
    else if (++errors === FAILING_AFTER) progress.publish({ failing: true });
  };
  const hooks: Hooks = { clockNow, onTile: () => progress.publish(), onTileError, burn: report.burn, stopped: () => stopped };
  const stopRaise = keepOnTop(viewer, live);
  // Where the divider was before this session, put back when it ends (the divider moves it while it runs).
  const splitWas = viewer.scene.splitPosition;
  report.progress(() => ({ ...NO_PROGRESS, budget: allowed }));
  findPair(target.lat, target.lon, new Date(target.firstReport), new Date(), broker, { signal: broker.signal })
    .then((r) => {
      if (stopped) return;
      if (r.kind === "none") { report.state({ kind: "none", region: r.region, missing: r.missing, screened: r.screened, listed: r.listed }); return; }
      const found = { before: r.before, after: r.after, region: r.region };
      laid = layPair(viewer, found, broker, live, budget.decoded, hooks, modeNow(found));
      report.state({ kind: "ready", ...found });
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
    Object.assign(live, { before: null, after: null, measure: null });
    if (!viewer.isDestroyed()) viewer.scene.splitPosition = splitWas;
  };
}

type Run = { session: string; state: PairState; progress: SceneProgress; burn: BurnState };
type Refs = { target: FireTarget | null; clock: number; mode: Mode };

/** The session's search, layers and numbers, restarted whenever the session key changes. */
function usePairRun(viewer: CesiumWidget | null, session: string | null, refs: React.RefObject<Refs>, live: Live): Run | null {
  const [run, setRun] = useState<Run | null>(null);
  useEffect(() => {
    const t = refs.current.target;
    if (!viewer || !session || !t) return;
    setRun({ session, state: SEARCHING, progress: NO_PROGRESS, burn: NOT_MEASURED });
    // Updates from a session that has been replaced are dropped.
    const update = (f: (r: Run) => Run) => setRun((prev) => (prev?.session === session ? f(prev) : prev));
    // Left (the target gone, or the yes withdrawn), the run goes with it: coming back to the same place is a new search,
    // never one render of the old answer.
    const stop = startLater(() => startPair(viewer, t, {
      state: (state) => update((r) => ({ ...r, state })),
      burn: (burn) => update((r) => ({ ...r, burn })),
      progress: (f) => update((r) => { const p = f(r.progress); return p === r.progress ? r : { ...r, progress: p }; }),
    }, live, () => refs.current.clock, (found) => {
      const m = refs.current.mode;
      return pairModes(found.before, found.after).includes(m) ? m : "true";
    }));
    return () => { stop(); setRun(null); };
  }, [viewer, session, refs, live]);
  return run && run.session === session ? run : null;
}

export function usePair(viewer: CesiumWidget | null, target: FireTarget | null, asked: boolean, clockMs: number, askedMode: Mode): PairView {
  const [attempt, setAttempt] = useState(0);
  const [live] = useState<Live>(emptyLive);
  const refs = useRef<Refs>({ target, clock: clockMs, mode: askedMode });
  useEffect(() => { refs.current = { target, clock: clockMs, mode: askedMode }; });
  const lat = target?.lat ?? null, lon = target?.lon ?? null, id = target?.id ?? null;
  // Worked out once per place, not on every clock tick.
  const box = useMemo(() => (lat !== null && lon !== null ? boxKey(lat, lon) : null), [lat, lon]);
  const session = viewer && asked && box && id ? `${id}|${box}#${attempt}` : null;
  const current = usePairRun(viewer, session, refs, live);

  const state = current?.state ?? (session ? SEARCHING : IDLE);
  const progress = current?.progress ?? NO_PROGRESS;
  const burn = current?.burn ?? NOT_MEASURED;
  const ready = state.kind === "ready" ? state : null;
  const modes = useMemo(() => (ready ? pairModes(ready.before, ready.after) : TRUE_ONLY), [ready]);
  const mode = ready ? (modes.includes(askedMode) ? askedMode : "true") : askedMode;
  const hiddenBefore = !!ready && hiddenAt(clockMs, ready.before.scene.taken.getTime());
  const hiddenAfter = !!ready && hiddenAt(clockMs, ready.after.scene.taken.getTime());
  const shown = !!ready && (mode === "severity" ? !hiddenAfter : !(hiddenBefore && hiddenAfter));

  useEffect(() => {
    if (ready && live.show && live.mode !== mode) live.show(mode);
    if (ready && mode === "severity") live.measure?.();
  }, [ready, mode, live]);
  useEffect(() => { followClock(live, clockMs); }, [clockMs, state, mode, live]);
  useGroundClear(viewer, shown);

  const hidden = useMemo(() => ({ before: hiddenBefore, after: hiddenAfter }), [hiddenBefore, hiddenAfter]);
  const retry = useCallback(() => setAttempt((a) => a + 1), []);
  const remeasure = useCallback(() => live.measure?.(), [live]);
  const stats = useCallback(() => live.after?.stats ?? null, [live]);
  const probe = useCallback(async (lat2: number, lon2: number, m: Mode) => {
    const { before, after } = live;
    if (m !== "severity" || !before || !after) return null;
    const [a, b] = await Promise.all([after.probe(lat2, lon2, m), before.probe(lat2, lon2, m)]);
    return a ? readingText(m, a, after.scene.assets, b ? { reading: b, bands: before.scene.assets } : undefined) : null;
  }, [live]);
  return useMemo(() => ({ state, progress, mode, askedMode, modes, hidden, burn, shown, retry, remeasure, probe, stats }),
    [state, progress, mode, askedMode, modes, hidden, burn, shown, retry, remeasure, probe, stats]);
}
