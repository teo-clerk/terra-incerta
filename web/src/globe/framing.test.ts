import { describe, expect, it } from "vitest";
import { bandLift, bandShift, EARTH_RADIUS_M, fitInBand, groundAngle, heightToFit, HOME_SHARE_OF_HEIGHT, HOME_SHARE_OF_WIDTH, homeHeight, landingPitch, liftAngle, obliqueView, type Vec3 } from "./framing";

const RAD = Math.PI / 180;
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: Vec3) => Math.sqrt(dot(a, a));

/** The Earth's diameter on screen, in pixels, seen from ``heightM`` with Cesium's field of view (which spans the
 * longer side): the silhouette of a sphere is the cone of half-angle asin(R / d) around the line to its centre. */
function globeDiameterPx(heightM: number, width: number, height: number, fov: number): number {
  const aspect = width / height;
  const halfTanY = aspect >= 1 ? Math.tan(fov / 2) / aspect : Math.tan(fov / 2);
  const focal = height / 2 / halfTanY;
  const alpha = Math.asin(EARTH_RADIUS_M / (EARTH_RADIUS_M + heightM));
  return 2 * focal * Math.tan(alpha);
}

describe("the landing view's height", () => {
  it("makes the Earth's diameter a fixed share of a landscape window's height", () => {
    for (const [w, h] of [[1440, 900], [1232, 640], [2560, 1080], [1024, 1024]]) {
      const m = homeHeight(w, h, 60 * RAD)!;
      expect(globeDiameterPx(m, w, h, 60 * RAD)).toBeCloseTo(HOME_SHARE_OF_HEIGHT * h, 6);
    }
  });

  it("sizes the Earth to a portrait window's width instead, a little wider than the screen", () => {
    const m = homeHeight(390, 844, 60 * RAD)!;
    expect(globeDiameterPx(m, 390, 844, 60 * RAD)).toBeCloseTo(HOME_SHARE_OF_WIDTH * 390, 6);
    expect(HOME_SHARE_OF_WIDTH).toBeGreaterThan(1);
  });

  it("comes closer than the old fixed landing height of 24,500 km on a desktop window", () => {
    const km = homeHeight(1440, 900, 60 * RAD)! / 1000;
    expect(km).toBeGreaterThan(14_000);
    expect(km).toBeLessThan(19_000);
  });

  it("gives no height for a window with no size or a field of view that is not one", () => {
    expect(homeHeight(0, 900, 60 * RAD)).toBeNull();
    expect(homeHeight(1440, 0, 60 * RAD)).toBeNull();
    expect(homeHeight(1440, 900, 0)).toBeNull();
    expect(homeHeight(1440, 900, Math.PI)).toBeNull();
    expect(homeHeight(Number.NaN, 900, 60 * RAD)).toBeNull();
  });
});

describe("the landing view's tilt, which centres the Earth in the band the chrome leaves", () => {
  const fovy = Math.PI / 3;
  it("looks straight down when the band is the whole canvas", () => {
    expect(landingPitch(900, 0, 900, fovy)).toBeCloseTo(-Math.PI / 2, 12);
  });

  it("tilts north, moving the Earth down the view, when the band starts below a header", () => {
    // The band's middle is 26 px below the canvas's: the Earth's centre must show 26 px lower.
    const pitch = landingPitch(900, 52, 900, fovy);
    const focal = 450 / Math.tan(fovy / 2);
    expect(pitch).toBeGreaterThan(-Math.PI / 2);
    expect(Math.tan(pitch + Math.PI / 2) * focal).toBeCloseTo(26, 9);
  });

  it("looks straight down when there is no band", () => {
    expect(landingPitch(900, 600, 500, fovy)).toBe(-Math.PI / 2);
  });
});

describe("the uncovered band of the canvas", () => {
  it("lifts nothing when the band is the whole canvas", () => {
    expect(bandLift(800, 0, 800)).toBe(0);
  });
  it("lifts by the distance between the canvas's middle and the band's middle", () => {
    // A phone: tabs cover the top 100 px, the sheet everything below 280 px.
    expect(bandLift(750, 100, 280)).toBe(185);
  });
  it("lowers the point when only the glass header covers the top", () => {
    expect(bandLift(900, 52, 900)).toBe(-26);
  });
  it("lifts nothing when nothing is left uncovered", () => {
    expect(bandLift(750, 300, 280)).toBe(0);
  });
  it("turns a lift in pixels into the angle the camera must look down by", () => {
    // 60° field of view over 600 px: the canvas edge, 300 px up, is 30° up.
    expect(liftAngle(300, 600, 60 * RAD)).toBeCloseTo(30 * RAD, 10);
    expect(liftAngle(0, 600, 60 * RAD)).toBe(0);
    expect(liftAngle(100, 0, 60 * RAD)).toBe(0);
  });
});

describe("the strip a side card leaves free", () => {
  it("is the whole canvas when nothing covers a side", () => {
    expect(bandShift(1440, 0, 1440)).toBe(0);
  });
  it("puts the point in the middle of what is left of the card (the card from x 1015 on)", () => {
    expect(bandShift(1440, 0, 1015)).toBe(-212.5);
  });
  it("between an open drawer and the card it barely moves on a wide screen", () => {
    expect(bandShift(1440, 396, 1015)).toBe(-14.5);
  });
  it("keeps the canvas's middle when the strip is empty", () => {
    expect(bandShift(800, 500, 400)).toBe(0);
  });
});

describe("an oblique view of a point", () => {
  it("stands the camera back along the line of sight, at the given range", () => {
    const v = obliqueView(0, -30 * RAD, 1000, 0);
    // Looking north and down 30°: the camera is south of the point and above it.
    expect(v.offset[0]).toBeCloseTo(0, 9);
    expect(v.offset[1]).toBeCloseTo(-1000 * Math.cos(30 * RAD), 9);
    expect(v.offset[2]).toBeCloseTo(500, 9);
    expect(len(v.offset)).toBeCloseTo(1000, 9);
  });
  it("looks at the point when there is nothing to lift", () => {
    const v = obliqueView(120 * RAD, -40 * RAD, 1, 0);
    const toPoint: Vec3 = [-v.offset[0], -v.offset[1], -v.offset[2]];
    expect(dot(v.direction, toPoint)).toBeCloseTo(1, 9);
    expect(dot(v.direction, v.up)).toBeCloseTo(0, 9);
    expect(len(v.up)).toBeCloseTo(1, 9);
  });
  it("turns down by the lift, so the point shows that far above the view's middle", () => {
    const lift = 15 * RAD;
    const v = obliqueView(290 * RAD, -32 * RAD, 1, lift);
    const toPoint: Vec3 = [-v.offset[0], -v.offset[1], -v.offset[2]];
    expect(Math.acos(dot(v.direction, toPoint))).toBeCloseTo(lift, 9);
    // Above the middle, not below it: the point lies on the camera's up side.
    expect(dot(v.up, toPoint)).toBeGreaterThan(0);
    expect(dot(v.direction, v.up)).toBeCloseTo(0, 9);
  });
  it("turns sideways by the side angle, so the point shows that far to the right (or left) of the middle", () => {
    const side = -12 * RAD;
    const v = obliqueView(70 * RAD, -35 * RAD, 1, 0, side);
    const toPoint: Vec3 = [-v.offset[0], -v.offset[1], -v.offset[2]];
    expect(Math.acos(dot(v.direction, toPoint))).toBeCloseTo(-side, 9);
    const right: Vec3 = [v.direction[1] * v.up[2] - v.direction[2] * v.up[1], v.direction[2] * v.up[0] - v.direction[0] * v.up[2],
      v.direction[0] * v.up[1] - v.direction[1] * v.up[0]];
    expect(dot(right, toPoint)).toBeLessThan(0); // a negative side angle: left of the middle
    expect(dot(v.up, toPoint)).toBeCloseTo(0, 9); // and not above or below it
    expect(dot(v.direction, v.up)).toBeCloseTo(0, 9);
  });
  it("turns up by a negative lift, so the point shows below the middle (the band under the glass header)", () => {
    const lift = -3 * RAD;
    const v = obliqueView(45 * RAD, -40 * RAD, 1, lift);
    const toPoint: Vec3 = [-v.offset[0], -v.offset[1], -v.offset[2]];
    expect(Math.acos(dot(v.direction, toPoint))).toBeCloseTo(-lift, 9);
    expect(dot(v.up, toPoint)).toBeLessThan(0);
    expect(dot(v.direction, v.up)).toBeCloseTo(0, 9);
  });
});

describe("a straight-down view, moved so the point shows above the middle", () => {
  it("moves nothing for no lift", () => {
    expect(groundAngle(1_000_000, 0)).toBe(0);
  });
  it("moves by about height × tan(angle) on the ground when close to it", () => {
    const theta = groundAngle(10_000, 10 * RAD)!;
    expect(theta * 6_371_000).toBeCloseTo(10_000 * Math.tan(10 * RAD), -1);
  });
  it("moves further than flat ground would allow when high up, because the Earth curves away", () => {
    const theta = groundAngle(3_000_000, 15 * RAD)!;
    expect(theta * 6_371_000).toBeGreaterThan(3_000_000 * Math.tan(15 * RAD));
  });
  it("gives up when that line of sight misses the Earth", () => {
    expect(groundAngle(20_000_000, 20 * RAD)).toBeNull();
  });
});

describe("the height that fits a picture's width", () => {
  it("is lower on a wide screen than on a tall phone, where the width sees less", () => {
    const wide = heightToFit(25_000, Math.PI / 3, 1440 / 900);
    const tall = heightToFit(25_000, Math.PI / 3, 390 / 844);
    expect(wide).toBeCloseTo((12_500 / Math.tan(Math.PI / 6)) * 1.15, 0);
    expect(tall).toBeGreaterThan(2 * wide);
    expect(tall).toBeLessThan(60_000);
  });
});

describe("a box fitted into the part of the canvas a panel leaves", () => {
  const FOV = Math.PI / 3;
  it("over the whole canvas, sits in its middle at the height that fits it", () => {
    const f = fitInBand({ widthM: 20_000, heightM: 20_000 }, { width: 1000, height: 1000 }, { left: 0, top: 0, right: 1000, bottom: 1000 }, FOV);
    expect(f.alt).toBeCloseTo(heightToFit(20_000, FOV, 1), 6);
    expect(f.eastM).toBeCloseTo(0, 6);
    expect(f.northM).toBeCloseTo(0, 6);
  });

  it("left of a side panel, the camera sits east of the box, so the box shows in the band's middle", () => {
    // 1440 x 900, panel from x = 990: the band is 990 wide and 848 tall below the header.
    const f = fitInBand({ widthM: 20_000, heightM: 20_000 }, { width: 1440, height: 900 }, { left: 0, top: 52, right: 990, bottom: 900 }, FOV);
    const metresPerPx = (1.15 * 20_000) / 848;
    expect(f.eastM).toBeCloseTo((720 - 495) * metresPerPx, 3);
    expect(f.northM).toBeCloseTo((476 - 450) * metresPerPx, 3);
    // The box's 20 km fit the band's height, with the margin.
    const fovy = 2 * Math.atan(Math.tan(FOV / 2) / 1.6);
    expect(f.alt).toBeCloseTo((metresPerPx * 900) / 2 / Math.tan(fovy / 2), 3);
  });

  it("above a phone's panel at the foot, the camera sits south of the box, so the box shows above the panel", () => {
    const f = fitInBand({ widthM: 20_000, heightM: 20_000 }, { width: 390, height: 844 }, { left: 0, top: 210, right: 390, bottom: 448 }, FOV);
    expect(f.northM).toBeLessThan(0);
    expect(f.eastM).toBeCloseTo(0, 6);
    // Fitted to the band's 238 px height, not the canvas's 390 px width: higher than the whole view would need.
    expect(f.alt).toBeGreaterThan(heightToFit(20_000, FOV, 390 / 844));
  });
});
