// The bottom left corner: the keys for whatever is drawn (the layer read on top, a Sentinel-2 picture, the painted
// strips), and one caption line naming the picture you are actually looking at, which changes as you zoom and opens
// the Layers list.

import type { ReactNode } from "react";
import { shownWords, tokenWords, type Shown } from "../layers/days";
import type { Layer } from "../lib/types";
import { PaintKey } from "../satellites/PaintKey";
import { OriginBadge } from "../ui/OriginBadge";

type Props = {
  layer: Layer | null;
  shown: Shown | null;
  loading: string | null;
  /** Whether the satellites' strips are painted on the globe, so their key belongs here. */
  paint: boolean;
  onOpenLayers: () => void;
  /** The clock's time, against which a frame layer's frame is told. */
  clockMs?: number;
  /** The keys of the layer read on top and of a Sentinel-2 picture, each present only while it is drawn. */
  children?: ReactNode;
  /** The plate of the look that is on, if any (looks/looks.ts): what it is, and whether the keys below apply. */
  lookText?: string | null;
};

/** "12 Nov 2026", "Frame of 13:00 UTC, 1 h before the clock", "Loading 5 Nov 2026…" or "From 2016": the day or
 * frame a picture shows, said as plainly as it can be. */
export function whenText(layer: Layer, shown: Shown | null, loading: string | null, clockMs?: number): string {
  if (loading) return `Loading ${tokenWords(loading)}…`;
  // A live service's date is when it was checked, not when its pictures were taken.
  if (layer.live) return "Dates vary";
  if (layer.tiles.temporal !== "static") return shown ? shownWords(shown, clockMs) : "";
  return `From ${(layer.data_date ?? "").slice(0, 4)}`;
}

export function NowShowing({ layer, shown, loading, paint, onOpenLayers, clockMs, children, lookText = null }: Props) {
  const when = layer ? whenText(layer, shown, loading, clockMs) : "";
  return (
    <>
      <div className="plates">
        {/* Announced by the globe view's own live region, which stays mounted (globe/GlobeView.tsx). */}
        {lookText && <p className="plate look-plate">{lookText}</p>}
        {children}
        {paint && <PaintKey className="plate" />}
      </div>
      <button type="button" className="caption now-showing" onClick={onOpenLayers}
        aria-label={layer ? `Now showing ${layer.title}, ${when}. Open the layers.` : "Now showing no imagery. Open the layers."}>
        <span className="caption-what">{layer ? layer.title : "No imagery"}</span>
        {layer && when && <span className="caption-when">{when}</span>}
        {layer && <OriginBadge origin={layer.origin} />}
      </button>
    </>
  );
}
