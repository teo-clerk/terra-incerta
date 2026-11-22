// The divider between a fire's two pictures on the globe: a real range input, so the keyboard and screen readers
// work it, drawn as a full-height line with a grip. Only the line takes the pointer; the globe around it stays
// draggable. Before is to its left and after to its right, each labelled with its date. It keeps its own place and
// writes Cesium's split directly, so dragging it redraws the globe, not the page.

import { Cartesian3, Ellipsoid, EllipsoidalOccluder } from "@cesium/core";
import { SceneTransforms, type CesiumWidget } from "@cesium/engine";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type RefObject } from "react";
import { formatDate } from "../lib/format";
import { boxMiddle, dividerMoved, shareOf, SPLIT_STEPS, startShare, stepped, valueOf } from "./split";
import type { Region } from "./stac";
import type { PairView } from "./usePair";

/** For the card's "Move it with the keyboard", which sends focus here. */
export const SPLIT_INPUT_ID = "fire-divider";

type Size = { width: number; height: number };

function useSize(ref: RefObject<HTMLElement | null>): Size {
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Measured at once, so the line is full height from the first frame, then kept as the window changes.
    const box = el.getBoundingClientRect();
    setSize({ width: box.width, height: box.height });
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

type Props = { viewer: CesiumWidget; view: PairView; before: Date; after: Date; region: Region; onLeave: () => void };

function Divider({ viewer, view, before, after, region, onLeave }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const leave = useRef(onLeave);
  useEffect(() => { leave.current = onLeave; });
  // Taken away while focused (the session ended, or severity was chosen by a shortcut): focus goes to the globe, not
  // the page. A layout effect's cleanup runs while the input is still in the document.
  useLayoutEffect(() => {
    const el = input.current;
    return () => { if (el && document.activeElement === el) leave.current(); };
  }, []);
  const { width, height } = useSize(input);
  // Where the session left it: mid-globe at first, and where the visitor put it when coming back from severity.
  const [share, setShare] = useState(() => viewer.scene.splitPosition);
  useEffect(() => { if (!viewer.isDestroyed()) viewer.scene.splitPosition = share; }, [viewer, share]);
  // Until the visitor moves it, it runs through the middle of the box on screen each time the camera comes to rest:
  // beside a story's panel the box is framed off the globe's middle, and the after picture would not show at all.
  // Not once the visitor has moved it (coming back from severity too), nor while the box is behind the Earth.
  useEffect(() => {
    const place = () => {
      if (dividerMoved.has(viewer) || viewer.isDestroyed()) return;
      const m = boxMiddle(region);
      const point = Cartesian3.fromDegrees(m.lon, m.lat);
      if (!new EllipsoidalOccluder(Ellipsoid.WGS84, viewer.camera.positionWC).isPointVisible(point)) return;
      const at = SceneTransforms.worldToWindowCoordinates(viewer.scene, point);
      const s = startShare(at ? at.x : null, viewer.canvas.clientWidth);
      if (s !== null) setShare(s);
    };
    place();
    return viewer.camera.moveEnd.addEventListener(place);
  }, [viewer, region]);
  const value = valueOf(share, width);
  const move = (v: number) => { dividerMoved.add(viewer); setShare(Math.min(1, Math.max(0, shareOf(v, width)))); };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    const next = stepped(value, e.key);
    if (next === null) return;
    e.preventDefault();
    move(next);
  };
  const style: CSSProperties = { ["--split-x" as string]: `${share * 100}%`, ["--split-h" as string]: `${height}px` };
  const side = (word: string, d: Date, hidden: boolean) => `${word} ${formatDate(d)}${hidden ? " (not shown yet: the clock is before it)" : ""}`;
  const valueText = `${Math.round(share * 100)} %: ${side("before", before, view.hidden.before)} to the left, ${side("after", after, view.hidden.after)} to the right`;
  const note = (hidden: boolean) => (hidden ? " · not yet" : "");
  return (
    <div className="split" style={style}>
      <input ref={input} id={SPLIT_INPUT_ID} type="range" className="split-input" min={0} max={SPLIT_STEPS} step={1} value={value}
        aria-label="Before and after divider" aria-valuetext={valueText}
        onChange={(e) => move(Number(e.target.value))} onKeyDown={onKey} />
      <span className="split-label split-before" aria-hidden="true">Before · {formatDate(before)}{note(view.hidden.before)}</span>
      <span className="split-label split-after" aria-hidden="true">After · {formatDate(after)}{note(view.hidden.after)}</span>
    </div>
  );
}

export function SplitHandle({ viewer, view, onLeave }: { viewer: CesiumWidget | null; view: PairView; onLeave: () => void }) {
  if (!viewer || view.state.kind !== "ready" || view.mode === "severity") return null;
  return <Divider viewer={viewer} view={view} before={view.state.before.scene.taken} after={view.state.after.scene.taken} region={view.state.region} onLeave={onLeave} />;
}
