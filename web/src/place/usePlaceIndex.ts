import { useEffect, useState } from "react";
import { dataUrl, fetchJson } from "../lib/data";
import { isPlaceIndex, type PlaceIndex } from "./search";

/** The bundled place index (about 130 kB compressed), loaded once the globe is up: it names clicked points and
 * answers the search box. A failure leaves both working on coordinates alone. */
export function usePlaceIndex(): { index: PlaceIndex | null; failed: boolean } {
  const [state, setState] = useState<{ index: PlaceIndex | null; failed: boolean }>({ index: null, failed: false });
  useEffect(() => {
    const controller = new AbortController();
    fetchJson(dataUrl("places.json"), isPlaceIndex, controller.signal)
      .then((index) => setState({ index, failed: false }))
      .catch(() => { if (!controller.signal.aborted) setState({ index: null, failed: true }); });
    return () => controller.abort();
  }, []);
  return state;
}
