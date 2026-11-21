// The corner plate: which picture you are actually looking at (it changes as you zoom), and what the painted
// stripes mean.

import type { ReactNode } from "react";
import { dayWords, type Shown } from "../layers/days";
import { formatDate } from "../lib/format";
import type { Layer } from "../lib/types";
import { OriginBadge } from "../ui/OriginBadge";

type Props = { layer: Layer | null; shown: Shown | null; loading: string | null; onOpenLayers: () => void; children?: ReactNode };

/** "12 Nov 2026", "Loading 5 Nov 2026…" or "From 2016": the day a picture shows, said as plainly as it can be. */
export function whenText(layer: Layer, shown: Shown | null, loading: string | null): string {
  if (loading) return `Loading ${formatDate(new Date(`${loading}T00:00:00Z`))}…`;
  if (layer.tiles.temporal === "daily") return shown ? dayWords(shown) : "";
  return `From ${(layer.data_date ?? "").slice(0, 4)}`;
}

/** The corner plates: the layer read on top (children), the picture underneath, and what the painted stripes mean. */
export function NowShowing({ layer, shown, loading, onOpenLayers, children }: Props) {
  const when = layer ? whenText(layer, shown, loading) : "";
  return (
    <div className="plates">
      {children}
      <button type="button" className="plate now-showing" onClick={onOpenLayers} aria-label={layer ? `Now showing ${layer.title}, ${when}. Open the layers.` : "Open the layers"}>
        <span className="plate-line">
          <span className="plate-label">Now showing</span> <span className="plate-what">{layer ? layer.title : "no imagery"}</span>
        </span>
        {layer && (
          <span className="plate-body">
            <span className="plate-when">{when}</span>
            <OriginBadge origin={layer.origin} />
          </span>
        )}
      </button>
      <div className="plate legend" role="note" aria-label="Painted stripes: what each satellite imaged in the last 12 hours">
        <span className="plate-label">Painted in the last 12 hours</span>
        <span className="legend-row"><span className="ink ink-optical" aria-hidden="true" />Camera, daylight only</span>
        <span className="legend-row"><span className="ink ink-wide" aria-hidden="true" />Wide camera</span>
        <span className="legend-row"><span className="ink ink-radar" aria-hidden="true" />Radar, day and night</span>
      </div>
    </div>
  );
}
