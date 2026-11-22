// The launches family on the globe page (fusion phase 4, stage 1). Nothing is fetched at landing: the family's code and
// its file are fetched the first time the Events drawer is opened with launches switched on, or a link names a launch.
// The page gets back the drawer's section, the card for a selected launch, the layer for the click test, and where a
// linked launch is (undefined while unknown, null if the file does not list it).

import { createElement, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { CesiumWidget } from "@cesium/engine";
import { FamilyDrawerStub, FamilyUnavailable } from "../families/Fallback";
import type { Nearable } from "../globe/picking";
import type { Launch } from "./launch";

type Family = typeof import("./launchesFamily");
type Data = Awaited<ReturnType<Family["loadLaunches"]>>;
type Load = { state: "idle" } | { state: "loading" } | { state: "failed"; message: string } | { state: "ready"; data: Data };

export interface LaunchesView {
  drawer: ReactNode;
  card: ReactNode | null;
  layers: readonly Nearable[];
  /** Opens the launch a click landed on ("launch-<id>"). */
  openHit: (id: string) => void;
  /** A launch by its id: undefined until the file has answered (or while it has failed), null if it is not listed. */
  launchOf: (id: string) => Launch | null | undefined;
}

type Options = {
  /** The Events drawer is open (the first time asks for the family). */
  drawerOpen: boolean;
  /** The event marks are revealed (globe/reveal.ts): launches follow them. */
  visible: boolean;
  /** The launch the card shows, if any. */
  selected: string | null;
  at: Date;
  now: Date;
  onOpen: (l: Launch) => void;
  onBack: (() => void) | null;
  onClose: () => void;
};

const NO_LAYERS: readonly Nearable[] = [];

export function useLaunches(viewer: CesiumWidget | null, { drawerOpen, visible, selected, at, now, onOpen, onBack, onClose }: Options): LaunchesView {
  const [on, setOn] = useState(true);
  const [asked, setAsked] = useState(false);
  const [family, setFamily] = useState<Family | null>(null);
  const [load, setLoad] = useState<Load>({ state: "idle" });
  const [attempt, setAttempt] = useState(0);
  const [layer, setLayer] = useState<ReturnType<Family["addLaunches"]> | null>(null);

  // Asked for once, by the drawer or a selected (linked) launch; kept after.
  useEffect(() => { if ((drawerOpen && on) || selected !== null) setAsked(true); }, [drawerOpen, on, selected]);

  useEffect(() => {
    if (!asked) return;
    const abort = new AbortController();
    setLoad({ state: "loading" });
    import("./launchesFamily")
      .then(async (f) => {
        setFamily(f);
        const data = await f.loadLaunches(abort.signal);
        if (!abort.signal.aborted) setLoad({ state: "ready", data });
      })
      .catch((error: unknown) => {
        if (abort.signal.aborted) return;
        window.reportError(error);
        setLoad({ state: "failed", message: error instanceof Error ? error.message : "an error" });
      });
    return () => abort.abort();
  }, [asked, attempt]);

  const data = load.state === "ready" ? load.data : null;
  useEffect(() => {
    if (!viewer || !family || !data || !on) return;
    const l = family.addLaunches(viewer, data.launches);
    setLayer(l);
    return () => { l.stop(); setLayer(null); };
  }, [viewer, family, data, on]);
  useEffect(() => { layer?.setVisible(visible); }, [layer, visible]);
  useEffect(() => { layer?.highlight(selected); }, [layer, selected]);

  const byId = useMemo(() => new Map((data?.launches ?? []).map((l) => [l.id, l])), [data]);
  const openHit = useCallback((id: string) => {
    const l = byId.get(id.replace(/^launch-/, ""));
    if (l) onOpen(l);
  }, [byId, onOpen]);
  const launchOf = useCallback((id: string) => (data ? byId.get(id) ?? null : undefined), [data, byId]);

  const listLoad = !on ? { state: "off" as const }
    : load.state === "ready" ? { state: "ready" as const, launches: load.data.launches, trueAt: load.data.file.trueAt, partial: load.data.file.partial }
      : load.state === "failed" ? load : { state: "loading" as const };
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const drawer = family
    ? createElement(family.LaunchList, { on, load: listLoad, at, now, selected, onSwitch: setOn, onRetry: retry, onSelect: onOpen })
    : asked
      ? createElement(FamilyDrawerStub, { id: "events-launches", title: "Launches", load: load.state === "failed" ? load : { state: "loading" as const }, onRetry: retry })
      : null;
  const shown = selected !== null && data ? byId.get(selected) ?? null : null;
  const card = family && data && shown
    ? createElement(family.LaunchCard, { key: shown.id, launch: shown, file: data.file, at, now, onBack, onClose })
    : selected !== null && load.state === "failed"
      ? createElement(FamilyUnavailable, { kicker: "Launch", message: load.message, onRetry: retry, onBack, onClose })
      : null;
  const layers = useMemo(() => (layer ? [layer] : NO_LAYERS), [layer]);
  return { drawer, card, layers, openHit, launchOf };
}
