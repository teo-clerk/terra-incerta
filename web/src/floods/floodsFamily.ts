// The flood extents' code that the landing page never loads: imported the first time the Events drawer opens with them
// switched on, or a link names an area.

import { loadFeedFile, type FeedFile } from "../feeds/load";
import { decodeFloods, imagedByThen, isFloodRecords, MAX_FLOOD_BYTES, type Flood, type FloodRecords } from "./flood";

export { addFloods, type FloodLayer, type FloodsDrawn } from "./floodLayer";
export { FloodCard } from "./FloodCard";
export { FloodList, type FloodLoad } from "./FloodList";

export interface LoadedFloods {
  file: FeedFile<FloodRecords>;
  floods: Flood[];
}

export async function loadFloods(signal: AbortSignal): Promise<LoadedFloods> {
  const file = await loadFeedFile("floods", isFloodRecords, signal, { maxBytes: MAX_FLOOD_BYTES });
  if (!imagedByThen(file.records.areas, file.trueAt.getTime())) throw new Error("The floods file is not in the expected form.");
  return { file, floods: decodeFloods(file.records.areas) };
}
