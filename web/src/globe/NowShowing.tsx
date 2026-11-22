// The bottom left corner: the keys for whatever is drawn (the layer read on top, a Sentinel-2 picture, the painted
// strips), and one caption line naming the picture you are actually looking at, which changes as you zoom and opens
// the Layers list.

import type { ReactNode } from "react";
import { dayWords, type Shown } from "../layers/days";
import { formatDate } from "../lib/format";
import type { Layer } from "../lib/types";
import { lookPlate, type Look } from "../looks/looks";
import { PaintKey } from "../satellites/PaintKey";
import { OriginBadge } from "../ui/OriginBadge";

type Props = {
  layer: Layer | null;
  shown: Shown | null;
  loading: string | null;
  /** Whether the satellites' strips are painted on the globe, so their key belongs here. */
  paint: boolean;
  onOpenLayers: () => void;
  /** The keys of the layer read on top and of a Sentinel-2 picture, each present only while it is drawn. */
  children?: ReactNode;
  /** The sensor look over the picture, if one is on: it is named here, and keys are said not to apply under it. */
  look?: Look | null;
  /** Whether any key is drawn in the plates (a layer's, a Sentinel-2 picture's or the paint's). */
  keyed?: boolean;
};

/** "12 Nov 2026", "Loading 5 Nov 2026…" or "From 2016": the day a picture shows, said as plainly as it can be. */
export function whenText(layer: Layer, shown: Shown | null, loading: string | null): string {
  if (loading) return `Loading ${formatDate(new Date(`${loading}T00:00:00Z`))}…`;
  if (layer.tiles.temporal === "daily") return shown ? dayWords(shown) : "";
  return `From ${(layer.data_date ?? "").slice(0, 4)}`;
}

export function NowShowing({ layer, shown, loading, paint, onOpenLayers, children, look = null, keyed = false }: Props) {
  const when = layer ? whenText(layer, shown, loading) : "";
  return (
    <>
      <div className="plates">
        {look && (
          <p className="plate look-plate" role="status">{lookPlate(look, keyed || paint)}</p>
        )}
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
