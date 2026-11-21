import { describe, expect, it } from "vitest";
import { burnedKm2, nbr, NO_EVIDENCE_HERE, NOT_MEASURED, regionAreaKm2, sampleRegion, SEVERITY, severityIndex, verdict } from "./severity";

describe("the normalised burn ratio", () => {
  it("is (near-infrared − shortwave infrared) / their sum", () => {
    expect(nbr(0.35, 0.08)).toBeCloseTo(0.27 / 0.43);
    expect(nbr(0.1, 0.3)).toBeCloseTo(-0.5);
  });

  it("counts reflectance below zero as zero and declines where the ground is too dark to say", () => {
    expect(nbr(0.05, -0.02)).toBe(1);
    expect(nbr(0.004, 0.003)).toBeNull();
  });
});

describe("Key and Benson's classes of the drop in burn ratio (dNBR)", () => {
  it("has seven classes in the USGS colours, from enhanced regrowth to high severity", () => {
    expect(SEVERITY.map((c) => c.label)).toEqual([
      "Enhanced regrowth, high", "Enhanced regrowth, low", "Unburned", "Low", "Moderate-low", "Moderate-high", "High",
    ]);
    expect(SEVERITY[6].rgb).toEqual([164, 31, 214]);
    expect(SEVERITY[2].rgb).toEqual([10, 224, 66]);
  });

  it("puts each threshold (× 1000) in the class above it", () => {
    const at = (d1000: number) => SEVERITY[severityIndex(d1000 / 1000)].label;
    expect(at(-251)).toBe("Enhanced regrowth, high");
    expect(at(-250)).toBe("Enhanced regrowth, low");
    expect(at(-101)).toBe("Enhanced regrowth, low");
    expect(at(-100)).toBe("Unburned");
    expect(at(99)).toBe("Unburned");
    expect(at(100)).toBe("Low");
    expect(at(269)).toBe("Low");
    expect(at(270)).toBe("Moderate-low");
    expect(at(440)).toBe("Moderate-high");
    expect(at(659)).toBe("Moderate-high");
    expect(at(660)).toBe("High");
    expect(at(1500)).toBe("High");
  });

  it("draws unburned ground see-through, so the burn stands out over the globe", () => {
    expect(SEVERITY[2].alpha).toBeLessThan(128);
    expect(SEVERITY.filter((c) => c.alpha === 255)).toHaveLength(6);
  });
});

describe("what a pair of pixels says", () => {
  const vegetated = nbr(0.35, 0.08), burnt = nbr(0.1, 0.3);

  it("is a class when both pictures see the ground", () => {
    expect(SEVERITY[verdict(4, 4, vegetated, burnt)].label).toBe("High");
    expect(SEVERITY[verdict(4, 5, vegetated, vegetated)].label).toBe("Unburned");
  });

  it("is no evidence where either picture's mask sees cloud, shadow or cirrus", () => {
    expect(verdict(9, 4, vegetated, burnt)).toBe(NO_EVIDENCE_HERE);
    expect(verdict(4, 3, vegetated, burnt)).toBe(NO_EVIDENCE_HERE);
  });

  it("is not measured over water, snow, no data, or ground too dark to read", () => {
    expect(verdict(6, 4, vegetated, burnt)).toBe(NOT_MEASURED);
    expect(verdict(4, 11, vegetated, burnt)).toBe(NOT_MEASURED);
    expect(verdict(0, 4, vegetated, burnt)).toBe(NOT_MEASURED);
    expect(verdict(4, 4, null, burnt)).toBe(NOT_MEASURED);
  });
});

describe("burned area over the searched box", () => {
  it("knows the box's area on the sphere", () => {
    // 0.3° × 0.2° at 42° N: about 24.8 km × 22.3 km.
    expect(regionAreaKm2({ west: 12.35, east: 12.65, south: 41.8, north: 42 })).toBeCloseTo(552.6, 0);
  });

  it("samples the box evenly and counts each verdict", () => {
    const r = { west: 0, east: 1, south: 0, north: 1 };
    // The western fifth burned high, a cloud over the northern half of the rest, everything else unburned.
    const counts = sampleRegion(r, 10, (lat, lon) => (lon < 0.2 ? 6 : lat > 0.5 ? NO_EVIDENCE_HERE : 2));
    expect(counts.samples).toBe(100);
    expect(counts.byClass[6]).toBe(20);
    expect(counts.noEvidence).toBe(40);
    expect(counts.byClass[2]).toBe(40);
    expect(counts.notMeasured).toBe(0);
  });

  it("adds up the burned classes (low to high), leaving regrowth and unburned out", () => {
    const counts = { byClass: [1, 2, 50, 4, 5, 6, 7], noEvidence: 20, notMeasured: 5, samples: 100 };
    expect(burnedKm2(counts, 200)).toBeCloseTo(((4 + 5 + 6 + 7) / 100) * 200);
  });
});
