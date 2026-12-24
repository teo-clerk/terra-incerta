// The visitor's own location, asked of the browser only on a press and kept in this page: the Places drawer and the
// first visit's welcome both ask through here.

import type { Place } from "./PlaceFinder";

const GEO_TIMEOUT_MS = 12_000;
const GEO_MAX_AGE_MS = 600_000;

export function geoError(code: number): string {
  if (code === 1) return "Location not shared. Click the globe or pick a place instead.";
  if (code === 3) return "Finding your location took too long. Click the globe instead.";
  return "Your location is unavailable here. Click the globe instead.";
}

/** Asks the browser for the location: a place marked as the visitor's own, or the sentence that says why there is none. */
export function askLocation(onPlace: (p: Place) => void, onFail: (message: string) => void): void {
  if (!("geolocation" in navigator)) { onFail(geoError(2)); return; }
  navigator.geolocation.getCurrentPosition(
    (pos) => onPlace({ lat: pos.coords.latitude, lon: pos.coords.longitude, name: "You are here", mine: true }),
    (err) => onFail(geoError(err.code)),
    { enableHighAccuracy: false, timeout: GEO_TIMEOUT_MS, maximumAge: GEO_MAX_AGE_MS },
  );
}
