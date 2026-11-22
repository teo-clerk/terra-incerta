import { describe, expect, it } from "vitest";
import type { EarthEvent, Report } from "../events/types";
import { SIGHTS } from "../place/sights";
import { chooseStory, sightOfTheDay, STORY_FIRE_MIN_DAYS, storyId, storyWords } from "./story";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 10, 21, 12);
const report = (daysAgo: number, value?: number, unit = "acres"): Report =>
  ({ at: NOW - daysAgo * DAY, lat: 31, lon: -89, magnitude: value === undefined ? null : { value, unit } });
const base = { feed: "EONET" as const, sources: [], depthKm: null, tsunami: false };
const fire = (id: string, title: string, reports: Report[]): EarthEvent => ({ ...base, id: `eonet-${id}`, kind: "fire", title, reports });

const oldSmall = fire("A", "Wildfire Red Hill, Perry, Mississippi", [report(9, 500), report(1, 800)]);
const oldLarge = fire("B", "Wildfire Long Valley, Nevada", [report(7, 3000, "hectare")]); // about 7,400 acres
const tooNew = fire("C", "Wildfire Fresh Start, Texas", [report(2, 90_000)]);
const burn = fire("D", "Prescribed Fire Cold Springs RX, Wasatch, Utah", [report(12, 50_000)]);
const noArea = fire("E", "Wildfire Unknown Size, Oregon", [report(8)]);
const storm: EarthEvent = { ...base, id: "eonet-S", kind: "storm", title: "Typhoon Cempaka", reports: [report(1, 65, "kts")] };
const none = new Set<string>();

describe("the story the landing view offers", () => {
  it("offers the largest wildfire first reported long enough ago for a picture after it", () => {
    const s = chooseStory([oldSmall, oldLarge, tooNew, storm], NOW, none);
    expect(s?.kind).toBe("event");
    expect(s?.id).toBe("eonet-B");
  });

  it("does not offer a fire reported too recently for a satellite to have passed since, or a planned burn", () => {
    expect(STORY_FIRE_MIN_DAYS).toBe(5);
    expect(chooseStory([tooNew, burn, storm], NOW, none)?.id).toBe("eonet-S");
  });

  it("puts a fire without a reported size after every fire with one", () => {
    expect(chooseStory([noArea, oldSmall], NOW, none)?.id).toBe("eonet-A");
    expect(chooseStory([noArea], NOW, none)?.id).toBe("eonet-E");
  });

  it("skips a story the visitor dismissed and offers the next", () => {
    expect(chooseStory([oldSmall, oldLarge], NOW, new Set(["eonet-B"]))?.id).toBe("eonet-A");
    expect(chooseStory([oldSmall, oldLarge, storm], NOW, new Set(["eonet-B", "eonet-A"]))?.id).toBe("eonet-S");
  });

  it("offers today's strongest storm or quake when no wildfire qualifies", () => {
    expect(chooseStory([storm, tooNew], NOW, none)).toMatchObject({ kind: "event", id: "eonet-S" });
  });

  it("offers a place worth a look when no event qualifies, the same one all day", () => {
    const s = chooseStory([], NOW, none);
    expect(s?.kind).toBe("sight");
    expect(s?.id).toBe(storyId(sightOfTheDay(NOW, none)!));
    expect(chooseStory([], NOW + 6 * 3_600_000, none)?.id).toBe(s?.id);
    expect(chooseStory([], NOW + DAY, none)?.id).not.toBe(s?.id);
  });

  it("offers the next place when today's was dismissed, and nothing once every place was", () => {
    const today = chooseStory([], NOW, none)!;
    const next = chooseStory([], NOW, new Set([today.id]))!;
    expect(next.kind).toBe("sight");
    expect(next.id).not.toBe(today.id);
    expect(chooseStory([], NOW, new Set(SIGHTS.map((s) => storyId(s))))).toBeNull();
  });

  it("gives events and places ids that cannot collide", () => {
    expect(storyId(storm)).toBe("eonet-S");
    expect(storyId(SIGHTS[0])).toBe(`sight-${SIGHTS[0].id}`);
  });
});

describe("the invitation's words for a story", () => {
  it("names a fire, when it was first reported and how large, and what its card can show", () => {
    const w = storyWords({ kind: "event", id: oldLarge.id, event: oldLarge }, NOW);
    expect(w.title).toBe("Wildfire Long Valley, Nevada");
    expect(w.line).toBe("First reported 14 Nov 2026, about 3,000\u00a0ha. Its card can look for 10\u00a0m pictures from before and after it.");
  });

  it("leaves out a fire's size when no report gives one", () => {
    expect(storyWords({ kind: "event", id: noArea.id, event: noArea }, NOW).line)
      .toBe("First reported 13 Nov 2026. Its card can look for 10\u00a0m pictures from before and after it.");
  });

  it("gives a storm's winds and how long ago it was last reported", () => {
    const w = storyWords({ kind: "event", id: storm.id, event: storm }, NOW);
    expect(w.title).toBe("Typhoon Cempaka");
    expect(w.line).toMatch(/^Sustained winds of 65 knots, last reported /);
  });

  it("gives a place worth a look its name and the first sentence of why", () => {
    const etna = SIGHTS.find((s) => s.id === "etna")!;
    const w = storyWords({ kind: "sight", id: storyId(etna), sight: etna }, NOW);
    expect(w.title).toBe("Etna");
    expect(w.line).toBe("Europe's most active volcano, about 3,300 m high.");
  });
});
