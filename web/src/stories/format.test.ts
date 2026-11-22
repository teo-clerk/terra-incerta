import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { storyProblems, type Chapter, type Story, type StoryContext } from "./format";

const registry = JSON.parse(readFileSync(new URL("../../public/data/layers.json", import.meta.url), "utf8")) as { layers: StoryContext["layers"] };
const DAY = 86_400_000;
const NOW = Date.parse("2026-11-22T12:00:00Z");
const CTX: StoryContext = { layers: registry.layers, window: { startMs: NOW - 30 * DAY, stopMs: NOW + 7 * DAY }, spans: { fires: { fromMs: NOW - DAY, toMs: NOW + DAY } } };

const chapter = (over: Partial<Chapter> = {}): Chapter => ({
  title: "Where it started",
  text: "NASA's event tracker first reported the fire here on 13 Nov 2026.",
  camera: { lat: 31.1, lon: -89.0, alt: 400_000, heading: 0, pitch: -90, roll: 0 },
  clock: { atMs: NOW - 9 * DAY },
  layers: ["viirs_true_colour"],
  source: ["eonet", "viirs_true_colour"],
  confidence: "reported",
  flightSec: 3,
  holdSec: 6,
  ...over,
});
const story = (chapters: Chapter[]): Story => ({ id: "wildfire:EONET_1", kind: "wildfire", title: "Wildfire near Perry", chapters, note: null });

describe("a story the player may play", () => {
  it("passes when every chapter's sources and layers resolve and its times are in reach", () => {
    expect(storyProblems(story([chapter(), chapter({ clock: { atMs: NOW }, families: ["fires"], layers: [], source: ["fires"], confidence: "measured" })]), CTX)).toEqual([]);
  });

  it("refuses a row from a host the visitor must ask first, a part, and a row that is not in the registry", () => {
    expect(storyProblems(story([chapter({ layers: ["meteosat_0_infrared"] })]), CTX)).toEqual(["chapter 1: meteosat_0_infrared is asked for only by the visitor's press"]);
    expect(storyProblems(story([chapter({ layers: ["goes_west_infrared"] })]), CTX)).toEqual(["chapter 1: goes_west_infrared is a part, drawn under its whole's switch"]);
    expect(storyProblems(story([chapter({ layers: ["nope"] })]), CTX)).toEqual(["chapter 1: no layer nope"]);
  });

  it("refuses a source that resolves nowhere, and a chapter with none", () => {
    expect(storyProblems(story([chapter({ source: ["eonet", "rumour"] })]), CTX)).toEqual(["chapter 1: no source rumour"]);
    expect(storyProblems(story([chapter({ source: [] })]), CTX)).toEqual(["chapter 1: no source given"]);
    expect(storyProblems(story([chapter({ source: ["cyclones-gdacs", "sentinel2", "wind"] })]), CTX)).toEqual([]);
  });

  it("refuses a time outside the clock's window, or outside a named family's span", () => {
    expect(storyProblems(story([chapter({ clock: { atMs: NOW - 40 * DAY } })]), CTX)).toEqual(["chapter 1: its time is outside the clock's window"]);
    expect(storyProblems(story([chapter({ families: ["fires"], source: ["fires"] })]), CTX)).toEqual(["chapter 1: fires has nothing at its time"]);
    expect(storyProblems(story([chapter({ clock: "keep", families: ["fires"], source: ["fires"] })]), CTX)).toEqual([]);
  });

  it("refuses long words, odd durations, poses off the Earth, and too many or no chapters", () => {
    expect(storyProblems(story([chapter({ text: "x".repeat(501) })]), CTX)).toEqual(["chapter 1: its text is over 500 characters"]);
    expect(storyProblems(story([chapter({ text: "🌍".repeat(251) })]), CTX)).toEqual(["chapter 1: its text is over 500 characters"]);
    expect(storyProblems(story([chapter({ flightSec: 21 })]), CTX)).toEqual(["chapter 1: its flight or hold is outside 0 to 20 s"]);
    expect(storyProblems(story([chapter({ holdSec: Number.NaN })]), CTX)).toEqual(["chapter 1: its flight or hold is outside 0 to 20 s"]);
    expect(storyProblems(story([chapter({ camera: { lat: 95, lon: 0, alt: 1000, heading: 0, pitch: -90, roll: 0 } })]), CTX)).toEqual(["chapter 1: its camera is off the Earth"]);
    expect(storyProblems(story([chapter({ camera: { ride: 0 } })]), CTX)).toEqual(["chapter 1: it rides no satellite"]);
    expect(storyProblems(story(Array.from({ length: 9 }, () => chapter())), CTX)).toEqual(["a story has 1 to 8 chapters"]);
    expect(storyProblems(story([]), CTX)).toEqual(["a story has 1 to 8 chapters"]);
  });
});
