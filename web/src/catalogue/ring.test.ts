import { readFileSync } from "node:fs";
import { gstime, twoline2satrec } from "satellite.js";
import { describe, expect, it } from "vitest";
import { decodeObjects, type CatalogueObject, type CatalogueRecords } from "./decode";
import { reckonEarthFixed, sampleOrbit, type Xyz } from "./motion";
import { orbitRing, ringAngle, ringPoints, type OrbitRing } from "./ring";

const file = JSON.parse(readFileSync(new URL("../../public/data/feeds/catalogue.json", import.meta.url), "utf8")) as { records: CatalogueRecords; true_at: string };
const AT = Date.parse(file.true_at);
const objects = decodeObjects(file.records, "catalogue");
const byNorad = (n: number) => objects.find((o) => o.norad === n)!;
const MINUTE = 60_000;

/** The ring's points turned Earth-fixed at ``atMs``, as the drawn polyline is by its model matrix. */
function fixedRing(ring: OrbitRing, atMs: number): Xyz[] {
  const a = ringAngle(ring, atMs, gstime(new Date(atMs)));
  const cos = Math.cos(a), sin = Math.sin(a);
  const out: Xyz[] = [];
  for (let k = 0; k < ring.positions.length; k += 3) {
    const x = ring.positions[k], y = ring.positions[k + 1], z = ring.positions[k + 2];
    out.push({ x: x * cos - y * sin, y: x * sin + y * cos, z });
  }
  return out;
}

/** Distance (m) from a point to the closed polyline through ``ring``. */
function toRing(p: Xyz, ring: Xyz[]): number {
  let best = Infinity;
  for (let k = 0; k < ring.length; k++) {
    const a = ring[k], b = ring[(k + 1) % ring.length];
    const ab = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
    const len2 = ab.x * ab.x + ab.y * ab.y + ab.z * ab.z;
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * ab.x + (p.y - a.y) * ab.y + (p.z - a.z) * ab.z) / len2)) : 0;
    best = Math.min(best, Math.hypot(p.x - a.x - t * ab.x, p.y - a.y - t * ab.y, p.z - a.z - t * ab.z));
  }
  return best;
}

/** Where the object is drawn at ``atMs``: a fresh sample reckoned Earth-fixed, as the layer draws it. */
function drawnAt(o: CatalogueObject, atMs: number): Xyz {
  const s = sampleOrbit(o.satrec!, atMs)!;
  return reckonEarthFixed(s, atMs, gstime(new Date(atMs)), { x: 0, y: 0, z: 0 });
}

const mostEccentric = objects.filter((o) => o.satrec).reduce((a, b) => (b.eccentricity > a.eccentricity ? b : a));

describe("an object's orbit ring", () => {
  it("passes through the object at its own time, with the seam opposite it", () => {
    const iss = byNorad(25544);
    const ring = orbitRing(iss.satrec!, AT)!;
    const fixed = fixedRing(ring, AT);
    const mid = fixed[fixed.length / 2];
    const p = drawnAt(iss, AT);
    expect(Math.hypot(mid.x - p.x, mid.y - p.y, mid.z - p.z)).toBeLessThan(1);
    // The first and last points are half an orbit from the object, on its far side.
    expect(Math.hypot(fixed[0].x - p.x, fixed[0].y - p.y, fixed[0].z - p.z)).toBeGreaterThan(12_000_000);
  });

  it.each([
    ["the ISS", 25544],
    ["a GPS satellite", objects.find((o) => o.cls === "navigation" && o.name.startsWith("GPS"))!.norad],
    ["a geostationary satellite", objects.find((o) => o.cls === "geostationary")!.norad],
    ["the most eccentric orbit in the file", mostEccentric.norad],
  ])("keeps %s on its ring, within a chord's depth, for an hour of clock time either way as the Earth and its plane turn", (_, norad) => {
    const o = byNorad(norad);
    const ring = orbitRing(o.satrec!, AT)!;
    for (const dt of [-60 * MINUTE, -20 * MINUTE, 0, 5 * MINUTE, 20 * MINUTE, 60 * MINUTE]) {
      const p = drawnAt(o, AT + dt);
      // A one-degree chord's middle lies r (1 − cos 0.5°) inside the orbit: 0.3 km low, 1.6 km geostationary.
      const depth = Math.hypot(p.x, p.y, p.z) * (1 - Math.cos((0.5 * Math.PI) / 180));
      expect(toRing(p, fixedRing(ring, AT + dt)), `${o.name} at +${dt / MINUTE} min`).toBeLessThan(1.1 * depth + 50);
    }
  });

  it("has the object where it should be along the ring, not just somewhere on it, minutes later", () => {
    const iss = byNorad(25544);
    const ring = orbitRing(iss.satrec!, AT)!;
    const n = ring.positions.length / 3;
    const periodMs = ((2 * Math.PI) / iss.satrec!.no) * MINUTE;
    for (const dt of [-20 * MINUTE, 20 * MINUTE]) {
      const fixed = fixedRing(ring, AT + dt);
      const p = drawnAt(iss, AT + dt);
      const nearest = fixed.reduce((best, q, k) => (Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) < Math.hypot(fixed[best].x - p.x, fixed[best].y - p.y, fixed[best].z - p.z) ? k : best), 0);
      expect(Math.abs(nearest - (n / 2 + (dt / periodMs) * n))).toBeLessThanOrEqual(2);
    }
  });

  it("uses more points the more eccentric the orbit, so no chord cuts far inside it at perigee", () => {
    expect(ringPoints(0)).toBe(360);
    expect(ringPoints(0.74)).toBeGreaterThan(3000);
    expect(ringPoints(0.99)).toBe(4096);
    expect(orbitRing(mostEccentric.satrec!, AT)!.positions.length).toBe(ringPoints(mostEccentric.eccentricity) * 3);
  });

  it("takes fewer points when asked (a class's rings, seen from far)", () => {
    expect(orbitRing(byNorad(25544).satrec!, AT, 90)!.positions.length).toBe(270);
  });

  it("is null when SGP4 has no state for part of the orbit", () => {
    const decayed = twoline2satrec(
      "1 25544U 98067A   08264.51782528 -.00002182  00000-0 -11606-4 0  2927",
      "2 25544  51.6416 247.4627 9990000 130.5360 325.0288 15.72125391563537",
    );
    expect(orbitRing(decayed, AT)).toBeNull();
  });
});
