// Universal Transverse Mercator on WGS 84, by Krüger's series to sixth order in the third flattening (Karney 2011,
// "Transverse Mercator with an accuracy of a few nanometers"): well under a millimetre within a zone and for a few
// degrees beyond it, which a Sentinel-2 tile at a zone's edge needs. Checked against pyproj in utm.test.ts.

export interface UtmZone {
  zone: number;
  south: boolean;
}

const A = 6_378_137;
const F = 1 / 298.257223563;
const K0 = 0.9996;
const FALSE_EASTING = 500_000;
const FALSE_NORTHING_SOUTH = 10_000_000;

const N = F / (2 - F);
const N2 = N * N, N3 = N2 * N, N4 = N3 * N, N5 = N4 * N, N6 = N5 * N;
/** The rectifying radius. */
const RADIUS = (A / (1 + N)) * (1 + N2 / 4 + N4 / 64 + N6 / 256);
const ECC = Math.sqrt(F * (2 - F));

const ALPHA = [
  N / 2 - (2 * N2) / 3 + (5 * N3) / 16 + (41 * N4) / 180 - (127 * N5) / 288 + (7891 * N6) / 37800,
  (13 * N2) / 48 - (3 * N3) / 5 + (557 * N4) / 1440 + (281 * N5) / 630 - (1983433 * N6) / 1935360,
  (61 * N3) / 240 - (103 * N4) / 140 + (15061 * N5) / 26880 + (167603 * N6) / 181440,
  (49561 * N4) / 161280 - (179 * N5) / 168 + (6601661 * N6) / 7257600,
  (34729 * N5) / 80640 - (3418889 * N6) / 1995840,
  (212378941 * N6) / 319334400,
];
const BETA = [
  N / 2 - (2 * N2) / 3 + (37 * N3) / 96 - N4 / 360 - (81 * N5) / 512 + (96199 * N6) / 604800,
  N2 / 48 + N3 / 15 - (437 * N4) / 1440 + (46 * N5) / 105 - (1118711 * N6) / 3870720,
  (17 * N3) / 480 - (37 * N4) / 840 - (209 * N5) / 4480 + (5569 * N6) / 90720,
  (4397 * N4) / 161280 - (11 * N5) / 504 - (830251 * N6) / 7257600,
  (4583 * N5) / 161280 - (108847 * N6) / 3991680,
  (20648693 * N6) / 638668800,
];
const DELTA = [
  2 * N - (2 * N2) / 3 - 2 * N3 + (116 * N4) / 45 + (26 * N5) / 45 - (2854 * N6) / 675,
  (7 * N2) / 3 - (8 * N3) / 5 - (227 * N4) / 45 + (2704 * N5) / 315 + (2323 * N6) / 945,
  (56 * N3) / 15 - (136 * N4) / 35 - (1262 * N5) / 105 + (73814 * N6) / 2835,
  (4279 * N4) / 630 - (332 * N5) / 35 - (399572 * N6) / 14175,
  (4174 * N5) / 315 - (144838 * N6) / 6237,
  (601676 * N6) / 22275,
];

const RAD = Math.PI / 180;

/** The zone of a WGS 84 / UTM code (EPSG 32601–32660 north, 32701–32760 south); null for any other system. */
export function utmFromEpsg(epsg: number): UtmZone | null {
  if (!Number.isInteger(epsg)) return null;
  const zone = epsg % 100;
  const base = epsg - zone;
  if (zone < 1 || zone > 60 || (base !== 32600 && base !== 32700)) return null;
  return { zone, south: base === 32700 };
}

const centralMeridian = (z: UtmZone): number => (z.zone - 1) * 6 - 180 + 3;

/** Longitude from the zone's central meridian, in (−180°, 180°], so a zone at the antimeridian works both sides. */
const fromMeridian = (lon: number, z: UtmZone): number => {
  const d = (((lon - centralMeridian(z)) % 360) + 540) % 360 - 180;
  return d === -180 ? 180 : d;
};

/** Easting and northing in metres of a WGS 84 latitude and longitude in degrees. */
export function toUtm(lat: number, lon: number, z: UtmZone): { e: number; n: number } {
  const phi = lat * RAD;
  const lambda = fromMeridian(lon, z) * RAD;
  const sinPhi = Math.sin(phi);
  // The conformal latitude, as its tangent.
  const t = Math.sinh(Math.atanh(sinPhi) - ECC * Math.atanh(ECC * sinPhi));
  const xiP = Math.atan2(t, Math.cos(lambda));
  const etaP = Math.atanh(Math.sin(lambda) / Math.sqrt(1 + t * t));
  let xi = xiP, eta = etaP;
  for (let j = 1; j <= 6; j++) {
    xi += ALPHA[j - 1] * Math.sin(2 * j * xiP) * Math.cosh(2 * j * etaP);
    eta += ALPHA[j - 1] * Math.cos(2 * j * xiP) * Math.sinh(2 * j * etaP);
  }
  return {
    e: FALSE_EASTING + K0 * RADIUS * eta,
    n: (z.south ? FALSE_NORTHING_SOUTH : 0) + K0 * RADIUS * xi,
  };
}

/** Latitude and longitude in degrees (longitude in [−180°, 180°)) of an easting and northing in metres. */
export function fromUtm(e: number, n: number, z: UtmZone): { lat: number; lon: number } {
  const xi = (n - (z.south ? FALSE_NORTHING_SOUTH : 0)) / (K0 * RADIUS);
  const eta = (e - FALSE_EASTING) / (K0 * RADIUS);
  let xiP = xi, etaP = eta;
  for (let j = 1; j <= 6; j++) {
    xiP -= BETA[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
    etaP -= BETA[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
  }
  const chi = Math.asin(Math.sin(xiP) / Math.cosh(etaP));
  let phi = chi;
  for (let j = 1; j <= 6; j++) phi += DELTA[j - 1] * Math.sin(2 * j * chi);
  const lon = centralMeridian(z) + Math.atan2(Math.sinh(etaP), Math.cos(xiP)) / RAD;
  return { lat: phi / RAD, lon: ((lon + 540) % 360) - 180 };
}
