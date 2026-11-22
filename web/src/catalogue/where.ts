// Where a catalogue object is at a moment, below it on the ground and how high: for flying to it from a link.

import { degreesLat, degreesLong, eciToGeodetic, gstime, propagate } from "satellite.js";
import type { GroundPoint } from "../satellites/orbit";
import type { CatalogueObject } from "./decode";

export function whereIs(o: CatalogueObject, at: Date): GroundPoint | null {
  if (!o.satrec) return null;
  const pv = propagate(o.satrec, at);
  if (!pv || !pv.position || typeof pv.position === "boolean") return null;
  const geo = eciToGeodetic(pv.position, gstime(at));
  return { lat: degreesLat(geo.latitude), lon: degreesLong(geo.longitude), heightKm: geo.height };
}
