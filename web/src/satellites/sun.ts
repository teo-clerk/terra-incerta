// Solar elevation at a point (NOAA low-precision algorithm, about 0.01° in declination).
// An optical instrument images only the sunlit ground, so a night pass is not an acquisition.

const toRad = (d: number) => (d * Math.PI) / 180;
const toDeg = (r: number) => (r * 180) / Math.PI;

function sunAt(at: Date): { declination: number; rightAscension: number; gmstDeg: number } {
  const jd = at.getTime() / 86_400_000 + 2440587.5;
  const n = jd - 2451545.0;
  const meanLon = (280.46 + 0.9856474 * n) % 360;
  const meanAnomaly = toRad((357.528 + 0.9856003 * n) % 360);
  const eclipticLon = toRad(meanLon + 1.915 * Math.sin(meanAnomaly) + 0.02 * Math.sin(2 * meanAnomaly));
  const obliquity = toRad(23.439 - 0.0000004 * n);
  const declination = Math.asin(Math.sin(obliquity) * Math.sin(eclipticLon));
  const rightAscension = Math.atan2(Math.cos(obliquity) * Math.sin(eclipticLon), Math.cos(eclipticLon));
  const gmstHours = (18.697374558 + 24.06570982441908 * n) % 24;
  return { declination, rightAscension, gmstDeg: gmstHours * 15 };
}

const wrapLon = (lon: number): number => ((((lon + 180) % 360) + 360) % 360) - 180;

export function solarElevationDeg(at: Date, latDeg: number, lonDeg: number): number {
  const { declination, rightAscension, gmstDeg } = sunAt(at);
  const hourAngle = toRad(gmstDeg + lonDeg) - rightAscension;
  const lat = toRad(latDeg);
  return toDeg(Math.asin(Math.sin(lat) * Math.sin(declination) + Math.cos(lat) * Math.cos(declination) * Math.cos(hourAngle)));
}

/** Where the sun is overhead: latitude = declination, longitude where the hour angle is zero. */
export function subsolarPoint(at: Date): { lat: number; lon: number } {
  const { declination, rightAscension, gmstDeg } = sunAt(at);
  return { lat: toDeg(declination), lon: wrapLon(toDeg(rightAscension) - gmstDeg) };
}

/** The longitude to centre an opening view on: the place, nudged toward the nearer day-night line so that the
 * terminator is in frame (by at most ``maxShift`` degrees). */
export function framingLon(placeLon: number, at: Date, maxShift = 45): number {
  const sub = subsolarPoint(at).lon;
  const toTerminator = [sub + 90, sub - 90].map((t) => wrapLon(t - placeLon)).sort((a, b) => Math.abs(a) - Math.abs(b))[0];
  return wrapLon(placeLon + Math.max(-maxShift, Math.min(maxShift, toTerminator * 0.6)));
}
