import { describe, expect, it } from "vitest";
import type { Departure } from "../fieldguide/departures";
import { nextPhoto } from "./nextPhoto";

const NOW = new Date("2026-12-24T21:46:00Z");
const row = (over: Partial<Departure>): Departure => ({ key: "1", name: "Sentinel-2C", instrument: "MSI, optical", daylightOnly: true,
  at: new Date("2026-12-25T12:42:00Z"), status: "SCHEDULED", tone: "normal", why: "", remark: "", ...over });
const ask = (rows: Departure[], over = {}) => nextPhoto({ rows, now: NOW, real: NOW, mine: false, local: () => null, ...over });

describe("the sentence a point's card opens with", () => {
  it("says who, when and what may spoil it, as a forecast", () => {
    expect(ask([row({})])).toEqual({ lead: "Sentinel-2C should photograph this place next, in 14\u00a0h\u00a056\u00a0min.", detail: "Fri 25, 12:42 UTC. Clouds can still hide the ground." });
  });
  it("speaks to the visitor about their own place, in their own time too", () => {
    const { lead, detail } = ask([row({})], { mine: true, local: () => "13:42" });
    expect(lead).toBe("Sentinel-2C should photograph you next, in 14\u00a0h\u00a056\u00a0min.");
    expect(detail).toContain("12:42 UTC (13:42 your time)");
  });
  it("does not call a radar's scan or an air measurement a photograph", () => {
    expect(ask([row({ name: "Sentinel-1C", instrument: "C-SAR, radar" })]).lead).toBe("Sentinel-1C should scan this place next, by radar, in 14\u00a0h\u00a056\u00a0min.");
    expect(ask([row({ name: "Sentinel-5P", instrument: "TROPOMI, atmosphere" })]).lead).toContain("should measure the air over this place next");
  });
  it("says when the pass may miss", () => {
    expect(ask([row({ status: "MAY MISS" })]).detail).toContain("might just miss");
  });
  it("says so while a pass is under way, still as a forecast", () => {
    expect(ask([row({ status: "IMAGING NOW", at: NOW })], { mine: true }).lead).toBe("Sentinel-2C should be photographing you right now.");
  });
  it("counts from the globe's clock, and says so, once that is not now", () => {
    const real = new Date("2026-12-20T00:00:00Z");
    expect(ask([row({})], { real }).lead).toBe("Sentinel-2C should photograph this place next, in 14\u00a0h\u00a056\u00a0min from the time on the clock.");
    expect(ask([row({ status: "IMAGING NOW", at: NOW })], { real }).lead).toContain("at the time on the clock");
  });
  it("says plainly when nothing passes, and when there is no data to say", () => {
    expect(ask([row({ at: null, status: "NO PASS 72H" })]).lead).toBe("None of these satellites should image this place in the next 72 hours.");
    expect(ask([]).lead).toMatch(/^No forecast/);
    expect(ask([row({ at: null, status: "CANCELLED" })]).lead).toMatch(/^No forecast/);
  });
});
