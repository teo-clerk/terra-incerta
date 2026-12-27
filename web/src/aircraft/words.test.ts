import { describe, expect, it } from "vitest";
import { altitudeWords, planeLead, planeTitle, sinceWords, sourceWords, speedWords } from "./words";

const plane = { id: "4ca7b5", callsign: "RYR12AB", type: "B738", altFt: 36000, gsKt: 451, track: 93, lat: 55.1, lon: 24.5, atMs: Date.parse("2026-11-23T09:00:00Z"), source: "adsb" as const };

describe("an aircraft's words", () => {
  it("name it by its callsign, or by its address when it gives none", () => {
    expect(planeTitle(plane)).toBe("RYR12AB");
    expect(planeTitle({ ...plane, callsign: null })).toBe("Aircraft 4CA7B5");
  });

  it("say where it was, when, and how it was moving then", () => {
    const now = new Date(plane.atMs + 41 * 60_000);
    expect(planeLead(plane, now)).toBe("Heard at 09:00 UTC at 36,000 ft, 451 knots, heading 093°. That was 41 minutes ago.");
    expect(planeLead({ ...plane, gsKt: null, track: null }, now)).toBe("Heard at 09:00 UTC at 36,000 ft. That was 41 minutes ago.");
  });

  it("gives the day once it is not today's (UTC), and the time only once", () => {
    const late = { ...plane, atMs: Date.parse("2026-12-26T23:20:00Z") };
    expect(planeLead(late, new Date("2026-12-26T23:59:59Z"))).toBe("Heard at 23:20 UTC at 36,000 ft, 451 knots, heading 093°. That was 39 minutes ago.");
    expect(planeLead(late, new Date("2026-12-27T00:01:00Z"))).toBe("Heard on 26 Dec 2026 at 23:20 UTC at 36,000 ft, 451 knots, heading 093°. That was 41 minutes ago.");
  });

  it("in units a reader knows too", () => {
    expect(altitudeWords(36000)).toBe("36,000 ft (11,000 m)");
    expect(altitudeWords(-200)).toBe("-200 ft (-60 m)");
    expect(speedWords(451)).toBe("451 knots (835 km/h)");
  });

  it("say where the position came from", () => {
    expect(sourceWords("adsb")).toMatch(/^Its own report/);
    expect(sourceWords("mlat")).toMatch(/^Worked out by receivers/);
    expect(sourceWords("tisb")).toMatch(/radar/);
  });

  it("say how far it has gone since, at that speed: a still picture is not where it is now", () => {
    expect(sinceWords(451, 3_600_000)).toBe("At that speed it would have flown about 840 km since.");
    expect(sinceWords(451, 30_000)).toBeNull();
    expect(sinceWords(null, 3_600_000)).toBeNull();
  });
});
