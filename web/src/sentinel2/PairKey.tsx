// The plate for a fire's two pictures, above the layer key: which is where (before left of the divider, after right
// of it), how to read the infrared colours, or the burn severity classes with the value under the cursor.

import type { CesiumWidget } from "@cesium/engine";
import { useHoverPoint } from "../globe/hooks";
import { formatDate } from "../lib/format";
import { HATCH_CSS, InfraredKey } from "./SceneKey";
import { SEVERITY } from "./severity";
import type { PairView } from "./usePair";
import { useSceneReading } from "./useScene";
import { MODE_WORDS } from "./words";

type Props = { viewer: CesiumWidget | null; view: PairView; active: boolean };

const swatch = (i: number) => `rgba(${SEVERITY[i].rgb.join(", ")}, ${SEVERITY[i].alpha / 255})`;

function SeverityKey() {
  // Worst first, as a reader looks for it.
  const order = [...SEVERITY.keys()].reverse();
  return (
    <span className="key-classes">
      {order.map((i) => (
        <span key={i} className="legend-row"><span className="ink" style={{ background: swatch(i) }} aria-hidden="true" />{SEVERITY[i].label}</span>
      ))}
      <span className="legend-row"><span className="ink" style={{ background: HATCH_CSS }} aria-hidden="true" />No evidence in either picture</span>
      <span className="key-note">Key and Benson&apos;s classes of the drop in burn ratio; water and snow are left out.</span>
    </span>
  );
}

export function PairKey({ viewer, view, active }: Props) {
  const ready = view.state.kind === "ready" ? view.state : null;
  const { shown } = view;
  const cursor = useHoverPoint(viewer, active && shown && view.mode === "severity");
  const reading = useSceneReading(view, cursor);
  if (!ready || !shown) return null;
  const date = (d: Date) => formatDate(d);
  return (
    <section className="plate key-plate scene-key" aria-label={`Key for the fire's Sentinel-2 pictures, ${MODE_WORDS[view.mode].label}`}>
      <span className="key-head">
        <span className="plate-label">{view.mode === "severity" ? "Burn severity" : "Before and after"}</span>{" "}
        <span className="plate-what">{view.mode === "severity" ? `${date(ready.before.scene.taken)} to ${date(ready.after.scene.taken)}` : MODE_WORDS[view.mode].label}</span>
      </span>
      {view.mode !== "severity" && (
        <span className="pair-sides">
          <span><span aria-hidden="true">◀ </span>Before, left · {ready.before.scene.satellite} · {date(ready.before.scene.taken)}</span>
          <span>After, right · {ready.after.scene.satellite} · {date(ready.after.scene.taken)}<span aria-hidden="true"> ▶</span></span>
        </span>
      )}
      {view.mode === "infrared" && <InfraredKey />}
      {view.mode === "true" && <span className="key-note">As the eye would see them; clouds and smoke are not hidden.</span>}
      {view.mode === "severity" && <SeverityKey />}
      {reading && <p className="key-reading"><span className="plate-label">Under the cursor</span> {reading}</p>}
    </section>
  );
}
