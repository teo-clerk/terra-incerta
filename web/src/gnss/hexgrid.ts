// The interference map's grid on the page (fusion phase 7, stage 4): which of the job's hexagons holds a place, so a
// click anywhere inside a cell opens it. The same plane and hexagons as the job's (src/eoatlas/feeds/hexgrid.py,
// whose numbers the tests repeat): pointy-top hexagons in a spherical Lambert azimuthal equal-area plane centred at
// 52° N 10° E.

const R_M = 6_371_007.181;
const RAD = Math.PI / 180;
const LAT0 = 52 * RAD;
const LON0 = 10 * RAD;
const SQRT3 = Math.sqrt(3);

/** A place's (x east, y north) in the plane, in metres. */
export function forward(lat: number, lon: number): [number, number] {
  const phi = lat * RAD;
  const lam = lon * RAD - LON0;
  const cosC = Math.sin(LAT0) * Math.sin(phi) + Math.cos(LAT0) * Math.cos(phi) * Math.cos(lam);
  const k = Math.sqrt(2 / (1 + cosC));
  return [R_M * k * Math.cos(phi) * Math.sin(lam), R_M * k * (Math.cos(LAT0) * Math.sin(phi) - Math.sin(LAT0) * Math.cos(phi) * Math.cos(lam))];
}

/** Python's round(): halves to even, so a place exactly on an edge lands where the job puts it. */
function roundHalfEven(v: number): number {
  const r = Math.round(v);
  return Math.abs(v % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

/** The id of the cell holding a place (``e50:4,13``: the edge in kilometres, then axial coordinates). */
export function cellIdAt(lat: number, lon: number, edgeKm: number): string {
  const [x, y] = forward(lat, lon);
  const size = edgeKm * 1000;
  const q = (SQRT3 / 3 * x - y / 3) / size;
  const r = (2 / 3 * y) / size;
  const s = -q - r;
  let rq = roundHalfEven(q);
  let rr = roundHalfEven(r);
  const rs = roundHalfEven(s);
  const dq = Math.abs(rq - q), dr = Math.abs(rr - r), ds = Math.abs(rs - s);
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  return `e${edgeKm}:${rq + 0},${rr + 0}`;
}
