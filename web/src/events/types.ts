// Live Earth events as the globe uses them: one shape for both feeds (NASA EONET and the USGS earthquake feed), so
// pins, tracks, cards and the drawer never care where an event came from.

export type EventKind = "storm" | "fire" | "ice" | "volcano" | "quake";

export const EVENT_KINDS: readonly EventKind[] = ["storm", "volcano", "ice", "fire", "quake"];

export interface Magnitude {
  value: number;
  /** As the feed gives it: "kts", "acres", "hectare", or a seismic magnitude type such as "mww". */
  unit: string;
}

/** One report of where the event was: a storm or an iceberg has many (its track), anything else one. */
export interface Report {
  /** Milliseconds since 1970, UTC. */
  at: number;
  lat: number;
  lon: number;
  magnitude: Magnitude | null;
}

export interface EventSource {
  name: string;
  /** Always https: anything else is dropped when the feed is read. */
  url: string;
}

export interface EarthEvent {
  /** "eonet-EONET_26331" or "usgs-us7000ty43": safe in a URL and as an entity id. */
  id: string;
  feed: "EONET" | "USGS";
  kind: EventKind;
  title: string;
  /** Oldest first, never empty. */
  reports: Report[];
  sources: EventSource[];
  /** Earthquakes only: hypocentre depth. */
  depthKm: number | null;
  /** Earthquakes only: USGS raised its tsunami flag (a large ocean quake, not a warning). */
  tsunami: boolean;
}

/** A deep-linkable event id: the feed, a dash, and the feed's own id. */
export const EVENT_ID = /^(eonet|usgs)-[A-Za-z0-9_]{1,40}$/;
