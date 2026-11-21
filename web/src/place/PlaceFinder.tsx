// The Places drawer: the yellow sign that finds when a satellite next photographs you (your location stays in this
// browser), places worth a look (sights.ts) with the reason to look, and typed coordinates.

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Icon } from "../ui/Icon";
import { SIGHTS, type Sight } from "./sights";

/** A place the card is about: ``mine`` for the visitor's own location (never written into a link), ``sight`` for one
 * of the places worth a look. */
export type Place = { lat: number; lon: number; name: string; mine?: boolean; sight?: string };

const GEO_TIMEOUT_MS = 12_000;

function geoError(code: number): string {
  if (code === 1) return "Location not shared. Click the globe or pick a place instead.";
  if (code === 3) return "Finding your location took too long. Click the globe instead.";
  return "Your location is unavailable here. Click the globe instead.";
}

type Props = {
  current: Place;
  /** The place worth a look whose card is open, if any. */
  openSight: string | null;
  onPick: (p: Place) => void;
  onSight: (s: Sight) => void;
};

export function PlaceFinder({ current, openSight, onPick, onSight }: Props) {
  const latest = useRef<Place | null>(current);
  useEffect(() => { latest.current = current; }, [current]);
  useEffect(() => () => { latest.current = null; }, []);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [lat, setLat] = useState("");
  const [lon, setLon] = useState("");

  const locate = () => {
    if (!("geolocation" in navigator)) { setMessage(geoError(2)); return; }
    setBusy(true);
    setMessage(null);
    const asked = latest.current;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (latest.current === null) return; // the drawer closed: the visitor may have clicked elsewhere since
        setBusy(false);
        // The visitor picked somewhere else while the fix was on its way: their later choice wins.
        if (latest.current !== asked) return;
        onPick({ lat: pos.coords.latitude, lon: pos.coords.longitude, name: "You are here", mine: true });
      },
      (err) => { if (latest.current === null) return; setBusy(false); setMessage(geoError(err.code)); },
      { enableHighAccuracy: false, timeout: GEO_TIMEOUT_MS, maximumAge: 600_000 },
    );
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const la = Number(lat), lo = Number(lon);
    if (lat.trim() === "" || lon.trim() === "" || !Number.isFinite(la) || !Number.isFinite(lo) || Math.abs(la) > 90 || Math.abs(lo) > 180) {
      setMessage("Latitude runs from −90 to 90 and longitude from −180 to 180.");
      return;
    }
    setMessage(null);
    onPick({ lat: la, lon: lo, name: `${la.toFixed(2)}°, ${lo.toFixed(2)}°` });
  };

  return (
    <div className="finder">
      <button type="button" className="sign-button" onClick={locate} disabled={busy}>
        <Icon name="arrow" size={22} />
        <span className="sign-text">
          <span>{busy ? "Finding you…" : "When will a satellite photograph me?"}</span>
          <span className="sign-sub">Uses your location in this browser only. Nothing is sent.</span>
        </span>
      </button>
      {message && <p className="finder-message" role="status">{message}</p>}
      <h3 id="sights-heading" className="drawer-h">Places worth a look</h3>
      <p className="drawer-note">Each opens at an angle that shows its shape, with the layer and the time of day that show it best.</p>
      <ul className="preset-list" aria-labelledby="sights-heading">
        {SIGHTS.map((sight) => {
          const open = openSight === sight.id;
          return (
            <li key={sight.id}>
              <button type="button" className={open ? "preset selected" : "preset"} aria-current={open || undefined}
                aria-labelledby={`sight-${sight.id}-name`} aria-describedby={`sight-${sight.id}-why`} onClick={() => onSight(sight)}>
                <span id={`sight-${sight.id}-name`} className="preset-name">{sight.name}</span>
                <span id={`sight-${sight.id}-why`} className="preset-why">{sight.why}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="finder-presets">
        <details className="finder-coords">
          <summary>Type coordinates</summary>
          <form onSubmit={submit} className="coords-form">
            <label>Lat <input inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value)} placeholder="41.83" /></label>
            <label>Lon <input inputMode="decimal" value={lon} onChange={(e) => setLon(e.target.value)} placeholder="12.67" /></label>
            <button type="submit" className="plate-button">Go</button>
          </form>
        </details>
      </div>
    </div>
  );
}
