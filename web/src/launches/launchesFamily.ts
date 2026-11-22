// The launches family's code that the landing page never loads (fusion phase 4, stage 1): imported the first time the
// Events drawer is opened with launches switched on, or a link names a launch.

import { loadFeedFile, type FeedFile } from "../feeds/load";
import { decodeLaunches, isLaunchRecords, type Launch, type LaunchRecord } from "./launch";

export { addLaunches, type LaunchLayer } from "./layer";
export { LaunchCard } from "./LaunchCard";
export { LaunchList, type LaunchLoad } from "./LaunchList";

export interface LoadedLaunches {
  file: FeedFile<LaunchRecord[]>;
  launches: Launch[];
}

export async function loadLaunches(signal: AbortSignal): Promise<LoadedLaunches> {
  const file = await loadFeedFile("launches", isLaunchRecords, signal);
  return { file, launches: decodeLaunches(file.records) };
}
