import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { camerasOf, isCameraRecords, nearestCamera, pictureUrl, type CameraRecords } from "./file";

const records = (): CameraRecords => ({
  id: ["C01503", "C01504", "C09001"],
  name: ["Inkoo", "Karkkila Korpi", "Åland Eckerö"],
  road: [51, 2, null],
  lat: [60.0537, 60.53, 60.2],
  lon: [23.9962, 24.2, 19.6],
  views: [["C0150301", "C0150302", "C0150309"], ["C0150401"], ["C0900101"]],
});

describe("the cameras' file, read as the publish check writes it", () => {
  it("takes the job's real list", () => {
    const file = JSON.parse(readFileSync("public/data/feeds/cameras.json", "utf8"));
    expect(isCameraRecords(file.records)).toBe(true);
    expect(camerasOf(file.records).length).toBeGreaterThan(700);
  });

  it("refuses a file whose columns or ids it could not trust", () => {
    const ok = (change: (r: CameraRecords) => unknown) => { const r = records(); change(r); return isCameraRecords(r); };
    expect(ok(() => undefined)).toBe(true);
    expect(ok((r) => { r.id[0] = "C1503"; })).toBe(false);
    expect(ok((r) => { r.id[1] = r.id[0]; })).toBe(false);
    expect(ok((r) => { r.name[0] = "x".repeat(61); })).toBe(false);
    expect(ok((r) => { r.name[0] = "Inkoo\u0000"; })).toBe(false);
    expect(ok((r) => { r.name[0] = "Ink\u202eoo"; })).toBe(false);
    expect(ok((r) => { r.name[0] = "\u{1F30D}".repeat(60); })).toBe(true);
    expect(ok((r) => { r.road[0] = 1.5; })).toBe(false);
    expect(ok((r) => { r.lat[0] = 52.5; })).toBe(false);
    expect(ok((r) => { r.views[0] = ["C0999901"]; })).toBe(false);
    expect(ok((r) => { r.views[0] = ["C0150301.jpg"]; })).toBe(false);
    expect(ok((r) => { r.views[0] = []; })).toBe(false);
    expect(ok((r) => { r.lon.pop(); })).toBe(false);
    expect(isCameraRecords(null)).toBe(false);
  });
});

describe("a camera's picture address", () => {
  it("is built only from a checked view id", () => {
    expect(pictureUrl("C0150301")).toBe("https://weathercam.digitraffic.fi/C0150301.jpg");
    for (const bad of ["C01503", "c0150301", "C0150301/../x", "https://x/C0150301", ""]) expect(pictureUrl(bad)).toBeNull();
  });
});

describe("the nearest camera to a place", () => {
  const cams = camerasOf(records());
  it("is the closest within 15 km, with its distance", () => {
    const near = nearestCamera(cams, 60.08, 24.0);
    expect(near?.camera.id).toBe("C01503");
    expect(near?.km).toBeCloseTo(2.9, 0);
  });
  it("is none farther away", () => {
    expect(nearestCamera(cams, 61.5, 25.0)).toBeNull();
    expect(nearestCamera([], 60.08, 24.0)).toBeNull();
  });
});
