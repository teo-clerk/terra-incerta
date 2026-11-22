// The key plate on the globe: the layer read on top, the day it shows, how to read its colours, and on a desktop
// the value under the cursor, for the day on screen. Without it an overlay is colour without meaning.

import type { CesiumWidget } from "@cesium/engine";
import { useHoverPoint } from "../globe/hooks";
import type { Layer } from "../lib/types";
import type { LegendView, PaletteEntry } from "./legend";
import { useValueAt, type PartShown } from "./useValueAt";

type Props = {
  viewer: CesiumWidget | null;
  layer: Layer;
  views: LegendView[] | null;
  keyLoading: boolean;
  palette: PaletteEntry[] | null;
  /** The day or frame on screen, which the cursor's value is read for. */
  day: string | null;
  /** The parts drawn under this layer's switch (one disc each), read where they are drawn. */
  parts: readonly PartShown[];
  /** "12 Nov 2026" for a day, "13:30 UTC, 22 Nov 2026" for a frame: what the reading is for. */
  dayLabel: string | null;
  /** "12 Nov 2026", "11 Nov 2026 · latest published" or "Loading 5 Nov 2026…". */
  dayText: string;
  failing: boolean;
  /** False while the plate is hidden (a drawer is open): no cursor readings are fetched then. */
  active: boolean;
  onOpenLayers: () => void;
};

function Ramp({ view, titled }: { view: Extract<LegendView, { kind: "ramp" }>; titled: boolean }) {
  return (
    <span className="key-ramp">
      {titled && <span className="key-map">{view.title}</span>}
      <span className="ramp" style={{ background: view.gradient }} aria-hidden="true" />
      <span className="ramp-labels"><span>{view.minLabel}</span><span>{view.units}</span><span>{view.maxLabel}</span></span>
    </span>
  );
}

function Classes({ view }: { view: Extract<LegendView, { kind: "classes" }> }) {
  return (
    <span className="key-classes">
      {view.classes.map((c) => (
        <span key={`${c.colour}-${c.label}`} className="legend-row"><span className="ink" style={{ background: c.colour }} aria-hidden="true" />{c.label}</span>
      ))}
      {view.typical && <span className="key-note">Typical colours, not exact ones.</span>}
    </span>
  );
}

export function LayerKey({ viewer, layer, views, keyLoading, palette, day, parts, dayLabel, dayText, failing, active, onOpenLayers }: Props) {
  const cursor = useHoverPoint(viewer, active && palette !== null);
  const reading = useValueAt(layer, day, palette, cursor, parts);
  const ramps = views?.filter((v) => v.kind === "ramp").length ?? 0;
  return (
    <section className="plate key-plate" aria-label={`Key for ${layer.title}`}>
      <button type="button" className="key-head link-button" onClick={onOpenLayers}>
        <span className="plate-label">{layer.category === "overlay" ? "On top" : "Key"}</span> <span className="plate-what">{layer.title}</span>
      </button>
      <span className="plate-when">{dayText}</span>
      {failing && <span className="key-note key-failing">Some tiles for this day did not load; what is missing is not data.</span>}
      {views === null
        ? <span className="key-note">{keyLoading ? "Loading the key…" : "The key for this layer did not load, so its colours cannot be read."}</span>
        : views.map((v) => (v.kind === "ramp" ? <Ramp key={v.title} view={v} titled={ramps > 1} /> : <Classes key={v.title} view={v} />))}
      {/* Not a live region: it changes with every mouse move. */}
      {reading && dayLabel && (
        <p className={`key-reading reading-${reading.kind}`}>
          <span className="plate-label">Under the cursor, {dayLabel}</span> {reading.text}
        </p>
      )}
    </section>
  );
}
