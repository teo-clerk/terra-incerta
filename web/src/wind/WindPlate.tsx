// The wind's plate (fusion phase 5, stage 3): which forecast is drawn and for what time (or that the clock is outside
// it), how to read the trails, and on a desktop the wind under the cursor at the clock's time.

import type { CesiumWidget } from "@cesium/engine";
import { useHoverPoint } from "../globe/hooks";
import { formatTime } from "../lib/format";
import { windWhen, type LoadedWind } from "./file";
import { blendAt, sampleBlend, windWords } from "./model";
import type { WindForm } from "./windLayer";

type Props = {
  viewer: CesiumWidget | null;
  wind: LoadedWind;
  atMs: number;
  form: WindForm;
  /** False while the plate is hidden (a drawer is open): the cursor is not read then. */
  active: boolean;
  onOpenLayers: () => void;
};

const INKS = [
  { alpha: 0.42, label: "Under 18 km/h" },
  { alpha: 0.68, label: "18 to 36 km/h" },
  { alpha: 0.95, label: "Over 36 km/h" },
] as const;

export function WindPlate({ viewer, wind, atMs, form, active, onOpenLayers }: Props) {
  const when = windWhen(wind, atMs);
  const cursor = useHoverPoint(viewer, active && when.inside);
  const blend = when.inside && cursor ? blendAt(wind.steps, atMs) : null;
  const here = blend && cursor ? sampleBlend(blend, cursor.lon, cursor.lat) : null;
  return (
    <section className="plate key-plate wind-plate" aria-label="Key for the wind at 10 m">
      <button type="button" className="key-head link-button" onClick={onOpenLayers}>
        <span className="plate-label">On top</span> <span className="plate-what">Wind at 10 m</span>
      </button>
      <span className="plate-when">{when.text}</span>
      {when.inside && (
        <span className="key-classes">
          {INKS.map((k) => (
            <span key={k.label} className="legend-row"><span className="ink wind-ink" style={{ opacity: k.alpha }} aria-hidden="true" />{k.label}</span>
          ))}
        </span>
      )}
      {when.inside && (
        <span className="key-note">
          {form === "still" ? "Still lines along the wind, as this device asks for less motion." : "Trails move downwind, brighter where it blows harder."}
        </span>
      )}
      {/* Not a live region: it changes with every mouse move. */}
      {here && (
        <p className="key-reading">
          <span className="plate-label">Under the cursor, {formatTime(new Date(atMs))} UTC</span> {windWords(here.u, here.v)}
        </p>
      )}
    </section>
  );
}
