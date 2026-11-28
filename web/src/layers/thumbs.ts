// The small pictures in the Layers drawer: each row's file under data/thumbs/, made by `make thumbs` from this
// globe, and the day they were made. They ship with the site, so showing one asks no other host.

import index from "./thumbs.json";

const PICTURES: ReadonlyMap<string, string> = new Map(Object.entries(index.pictures));

/** The row's picture, relative to the page, or null when the row has none. */
export function thumbOf(id: string): string | null {
  return PICTURES.get(id) ?? null;
}

/** The day `make thumbs` last ran, at midnight UTC. */
export const madeOn: Date = new Date(`${index.made}T00:00:00Z`);
