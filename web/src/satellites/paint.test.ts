import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { ElementsFile, SatelliteRecord } from "../lib/types";
import { distanceKm, swathEdgesAt, track } from "./orbit";
import { CoveragePainter, inkFor, paintable, STEP_MS, stripAlpha, toPx, unwrapRing, WINDOW_MS, windowKeys } from "./paint";

const here = dirname(fileURLToPath(import.meta.url));
const elements: ElementsFile = JSON.parse(readFileSync(join(here, "..", "..", "public", "data", "elements.json"), "utf8"));
const byName = (name: string) => elements.satellites.find((s) => s.name === name) as SatelliteRecord;

describe("which instruments paint, and with which ink", () => {
  it("optical paints the camera ink, radar the radar ink; an ended satellite and an atmosphere sounder do not paint", () => {
    expect(inkFor(byName("Sentinel-2C"))).toBe("optical");
    expect(inkFor(byName("Sentinel-1C"))).toBe("radar");
    expect(inkFor(byName("Sentinel-3A"))).toBe("optical-wide");
    expect(inkFor(byName("Sentinel-1A"))).toBeNull();
    expect(inkFor(byName("Sentinel-5P"))).toBeNull();
  });
  it("partner satellites are drawn with their tracks only: no paint, however narrow their strip", () => {
    expect(inkFor(byName("Landsat 9"))).toBeNull();
    expect(inkFor(byName("NOAA-20"))).toBeNull();
  });
});

describe("swath edges", () => {
  it("Sentinel-2's edges are its 290 km swath apart; Sentinel-1's both lie right of the track", () => {
    const s2 = track(byName("Sentinel-2C"))!;
    const e = swathEdgesAt(s2, s2.epoch)!;
    expect(distanceKm(e.left, e.right)).toBeGreaterThan(280);
    expect(distanceKm(e.left, e.right)).toBeLessThan(300);
    const s1 = track(byName("Sentinel-1C"))!;
    const f = swathEdgesAt(s1, s1.epoch)!;
    const width = distanceKm(f.left, f.right);
    expect(width).toBeGreaterThan(200);
    expect(width).toBeLessThan(300);
  });
  it("optical samples paint only in daylight; radar paints at night too", () => {
    const s2 = track(byName("Sentinel-2C"))!;
    const s1 = track(byName("Sentinel-1C"))!;
    let lit = 0, dark = 0, radar = 0;
    for (let m = 0; m < 100; m++) {
      const at = new Date(s2.epoch.getTime() + m * 60_000);
      const a = swathEdgesAt(s2, at)!;
      if (paintable(s2, a, "optical")) lit++; else dark++;
      if (paintable(s1, swathEdgesAt(s1, at)!, "radar")) radar++;
    }
    // One 100-minute orbit: roughly half of it in daylight.
    expect(lit).toBeGreaterThan(25);
    expect(dark).toBeGreaterThan(25);
    expect(radar).toBe(100);
  });
  it("no paint once the elements are past their age limit (R3)", () => {
    const s2 = track(byName("Sentinel-2C"))!;
    const late = new Date(s2.epoch.getTime() + 30 * 86_400_000);
    expect(paintable(s2, swathEdgesAt(s2, late)!, "radar")).toBe(false);
  });
});

describe("texture geometry", () => {
  it("projects equirectangularly", () => {
    expect(toPx({ lat: 90, lon: -180 }, 360, 180)).toEqual([0, 0]);
    expect(toPx({ lat: 0, lon: 0 }, 360, 180)).toEqual([180, 90]);
  });
  it("a strip crossing the antimeridian is drawn on both edges of the texture", () => {
    const { lons, shifts } = unwrapRing([170, 179, -179, -170]);
    expect(lons).toEqual([170, 179, 181, 190]);
    expect(shifts).toEqual([0, -360]);
    expect(unwrapRing([10, 20, 30]).shifts).toEqual([0]);
  });
  it("strips fade with age and vanish after the window; the window holds one sample per step", () => {
    expect(stripAlpha(0)).toBe(1);
    // One fading time is 2.5 h: the last two or three passes stand out, older ones are a wash.
    expect(stripAlpha(2.5 * 3_600_000)).toBeCloseTo(Math.exp(-1), 6);
    expect(stripAlpha(WINDOW_MS + 1)).toBe(0);
    expect(stripAlpha(4 * 3_600_000, "optical-wide")).toBe(0);
    expect(windowKeys(10 * STEP_MS).length).toBe(WINDOW_MS / STEP_MS + 1);
    expect(windowKeys(10 * STEP_MS + 5).length).toBe(WINDOW_MS / STEP_MS);
  });
});

/** A document whose canvases record what is drawn, enough to test the painter without a browser. */
function fakeDocument() {
  const drawn = { fills: 0, clears: 0 };
  const context = {
    fillStyle: "", strokeStyle: "", lineWidth: 1, globalAlpha: 1,
    clearRect: () => { drawn.clears += 1; },
    fill: () => { drawn.fills += 1; },
    beginPath: () => undefined, moveTo: () => undefined, lineTo: () => undefined, closePath: () => undefined, stroke: () => undefined,
    createPattern: () => "hatch",
  };
  const doc = { createElement: () => ({ width: 0, height: 0, getContext: () => context }) } as unknown as Document;
  return { doc, drawn };
}

describe("the coverage painter", () => {
  const fleet = elements.satellites.map(track).filter((t): t is NonNullable<typeof t> => t !== null);
  const at = new Date(Math.max(...fleet.map((t) => t.epoch.getTime())));

  it("paints strips into the back canvas and swaps it to the front", () => {
    const { doc, drawn } = fakeDocument();
    const painter = new CoveragePainter(fleet, doc);
    expect(painter.isEmpty).toBe(false);
    const before = painter.image;
    expect(painter.update(at, 10_000, 0)).toBe(true);
    expect(drawn.fills).toBeGreaterThan(20);
    expect(painter.image).not.toBe(before);
  });
  it("goes quiet when nothing moves, and repaints a moved clock at most four times a second", () => {
    const { doc, drawn } = fakeDocument();
    const painter = new CoveragePainter(fleet, doc);
    painter.update(at, 10_000, 0);
    painter.update(at, 10_000, 300); // one follow-up repaint after a fill is allowed
    const clears = drawn.clears;
    expect(painter.update(at, 10_000, 10_000)).toBe(false);
    expect(drawn.clears).toBe(clears);
    const step = (n: number) => new Date(at.getTime() + n * STEP_MS);
    expect(painter.update(step(1), 10_000, 10_100)).toBe(true);
    expect(painter.update(step(2), 10_000, 10_200)).toBe(false);
    expect(painter.update(step(2), 10_000, 10_400)).toBe(true);
  });
  it("starts afresh after a jump longer than the window, and paints nothing for a fleet that cannot paint", () => {
    const { doc } = fakeDocument();
    const painter = new CoveragePainter(fleet, doc);
    painter.update(at, 10_000, 0);
    expect(painter.update(new Date(at.getTime() + 2 * WINDOW_MS), 10_000, 5_000)).toBe(true);
    const idle = new CoveragePainter(fleet.filter((t) => inkFor(t.record) === null), fakeDocument().doc);
    expect(idle.isEmpty).toBe(true);
  });
});
