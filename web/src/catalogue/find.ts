// Finding a catalogue object by name or catalogue number: the keyboard's way to an object's card, since its point on
// the globe opens only to a pointer.

import type { CatalogueObject } from "./decode";

/** Up to ``max`` objects whose name contains the query (those starting with it first) or whose catalogue number
 * starts with it (an exact number first); ties alphabetically. */
export function findObjects(objects: readonly CatalogueObject[], query: string, max: number): CatalogueObject[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const isNumber = /^\d+$/.test(q);
  const ranked: { o: CatalogueObject; rank: number }[] = [];
  for (const o of objects) {
    const name = o.name.toLowerCase();
    const n = String(o.norad);
    let rank = -1;
    if (isNumber && n === q) rank = 0;
    else if (isNumber && n.startsWith(q)) rank = 1;
    else if (name.startsWith(q)) rank = 2;
    else if (name.includes(q)) rank = 3;
    if (rank >= 0) ranked.push({ o, rank });
  }
  return ranked
    .sort((a, b) => a.rank - b.rank || a.o.name.localeCompare(b.o.name) || a.o.norad - b.o.norad)
    .slice(0, max)
    .map(({ o }) => o);
}
