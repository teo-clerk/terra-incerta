// The live picture's plate on the globe, above the layer key: which view is on screen, how to read its colours,
// and on a desktop the value under the cursor, read only from bytes already streamed.

import type { CesiumWidget } from "@cesium/engine";
import { useHoverPoint } from "../globe/hooks";
import { formatDate } from "../lib/format";
import { HATCH_GAP, HATCH_STRIPE } from "./bands";
import { INFRARED_KEY, NDVI_RAMP, rampCss } from "./palette";
import { useSceneReading, type SceneView } from "./useScene";
import { MODE_WORDS } from "./words";

type Props = {
  viewer: CesiumWidget | null;
  view: SceneView;
  /** False while the plates are covered (a drawer is open): no cursor readings then. */
  active: boolean;
};

const rgba = (c: readonly number[]) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${(c[3] ?? 255) / 255})`;
export const HATCH_CSS = `repeating-linear-gradient(135deg, ${rgba(HATCH_STRIPE)} 0 2px, ${rgba(HATCH_GAP)} 2px 6px)`;

function VegetationKey() {
  return (
    <>
      <span className="key-ramp">
        <span className="ramp" style={{ background: rampCss(NDVI_RAMP.stops) }} aria-hidden="true" />
        <span className="ramp-labels"><span>{NDVI_RAMP.minLabel}</span><span>{NDVI_RAMP.units}</span><span>{NDVI_RAMP.maxLabel}</span></span>
      </span>
      <span className="legend-row"><span className="ink" style={{ background: HATCH_CSS }} aria-hidden="true" />No evidence: cloud, shadow or cirrus</span>
    </>
  );
}

export function InfraredKey() {
  return (
    <span className="key-classes">
      {INFRARED_KEY.map((k) => (
        <span key={k.label} className="legend-row"><span className="ink" style={{ background: `rgb(${k.rgb.join(", ")})` }} aria-hidden="true" />{k.label}</span>
      ))}
      <span className="key-note">Typical colours, not exact ones.</span>
    </span>
  );
}

export function SceneKey({ viewer, view, active }: Props) {
  const shown = view.state.kind === "ready" && !view.hidden;
  const cursor = useHoverPoint(viewer, active && shown);
  const reading = useSceneReading(view, cursor);
  if (view.state.kind !== "ready" || view.hidden) return null;
  const { scene } = view.state.found;
  return (
    <section className="plate key-plate scene-key" aria-label={`Key for the live Sentinel-2 picture, ${MODE_WORDS[view.mode].label}`}>
      <span className="key-head"><span className="plate-label">Live picture</span> <span className="plate-what">{MODE_WORDS[view.mode].label}</span></span>
      <span className="plate-when">{scene.satellite} · {formatDate(scene.taken)}</span>
      {view.mode === "vegetation" && <VegetationKey />}
      {view.mode === "infrared" && <InfraredKey />}
      {view.mode === "true" && <span className="key-note">As the eye would see it; clouds are not hidden.</span>}
      {/* Not a live region: it changes with every mouse move. */}
      {reading && <p className="key-reading"><span className="plate-label">Under the cursor</span> {reading}</p>}
    </section>
  );
}
