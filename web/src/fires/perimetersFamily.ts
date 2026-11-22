// The perimeters family's code that the landing page never loads (fusion phase 4, stage 2): imported the first time
// the Events drawer opens with perimeters switched on, a wildfire's card opens, or a link names a perimeter.

import { loadFeedFile, type FeedFile } from "../feeds/load";
import { decodePerimeters, isPerimeterRecords, type Perimeter, type PerimeterRecord } from "./perimeter";

export { addPerimeters, type PerimeterLayer } from "./perimeterLayer";
export { PerimeterCard } from "./PerimeterCard";
export { PerimeterList, type PerimeterLoad } from "./PerimeterList";
export { PerimeterSection } from "./PerimeterSection";

export interface LoadedPerimeters {
  file: FeedFile<PerimeterRecord[]>;
  perimeters: Perimeter[];
}

export async function loadPerimeters(signal: AbortSignal): Promise<LoadedPerimeters> {
  const file = await loadFeedFile("perimeters", isPerimeterRecords, signal);
  return { file, perimeters: decodePerimeters(file.records) };
}
