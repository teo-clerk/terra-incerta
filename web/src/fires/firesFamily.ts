// The fire detections' code that the landing page never loads (fusion phase 4, stage 3): imported the first time the
// Events drawer opens with fire detections switched on, a wildfire's card opens, or a link names a fire.

import { loadFeedFile, type FeedFile } from "../feeds/load";
import { decodeFires, isFireRecords, type Fire, type FireRecords } from "./fire";

export { addFires, type FireLayer } from "./fireLayer";
export { FireCard } from "./FireCard";
export { FireList, type FireLoad } from "./FireList";
export { FireSection } from "./FireSection";

export interface LoadedFires {
  file: FeedFile<FireRecords>;
  fires: Fire[];
}

export async function loadFires(signal: AbortSignal): Promise<LoadedFires> {
  const file = await loadFeedFile("fires", isFireRecords, signal);
  return { file, fires: decodeFires(file.records) };
}
