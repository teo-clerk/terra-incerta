import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchJson, isAnyObject, isRegistry } from "./data";

const here = dirname(fileURLToPath(import.meta.url));
const compiled: unknown = JSON.parse(readFileSync(join(here, "..", "..", "public", "data", "layers.json"), "utf8"));
const layer = { id: "x", title: "T", attribution: "A", opacity: 1, lighting: "any", category: "base", origin: "official", producer: "P", licence: "L", data_date: "2021-01-01",
  legend: null, made_by: [], resolution_m: 10,
  tiles: { type: "xyz", url: "https://x/{z}/{x}/{y}.png", min_zoom: 0, max_zoom: 9, tile_size: 256, temporal: "static", lag_days: 1 } };

describe("the registry shape check", () => {
  it("accepts the compiled registry, daily layers included", () => {
    expect(isRegistry(compiled)).toBe(true);
  });
  it("accepts a missing date only on a daily layer", () => {
    expect(isRegistry({ layers: [{ ...layer, data_date: null, tiles: { ...layer.tiles, temporal: "daily" } }] })).toBe(true);
    expect(isRegistry({ layers: [{ ...layer, data_date: null }] })).toBe(false);
    const frames = { ...layer, data_date: null, tiles: { ...layer.tiles, temporal: "subdaily", step_minutes: 10, lag_minutes: 60, max_age_minutes: 180 } };
    expect(isRegistry({ layers: [frames] })).toBe(true);
    expect(isRegistry({ layers: [{ ...frames, tiles: { ...frames.tiles, step_minutes: 7 } }] })).toBe(false);
    expect(isRegistry({ layers: [{ ...frames, tiles: { ...frames.tiles, lag_minutes: null } }] })).toBe(false);
    expect(isRegistry({ layers: [{ ...frames, tiles: { ...frames.tiles, temporal: "hourly" } }] })).toBe(false);
    expect(isRegistry({ layers: [{ ...frames, id: "whole" }, { ...frames, part_of: "whole" }] })).toBe(true);
    expect(isRegistry({ layers: [{ ...frames, part_of: 3 }] })).toBe(false);
    // A part of nothing, or of a part, would never be listed or switched on.
    expect(isRegistry({ layers: [{ ...frames, part_of: "nowhere" }] })).toBe(false);
    expect(isRegistry({ layers: [{ ...frames, id: "a" }, { ...frames, id: "b", part_of: "a" }, { ...frames, id: "c", part_of: "b" }] })).toBe(false);
    expect(isRegistry({ layers: [{ ...frames, tiles: { ...frames.tiles, lon_band: [-106, 50] } }] })).toBe(true);
    expect(isRegistry({ layers: [{ ...frames, tiles: { ...frames.tiles, lon_band: [50, -106] } }] })).toBe(false);
    expect(isRegistry({ layers: [{ ...layer, producer: 3 }] })).toBe(false);
  });
});

describe("the shape check reads every field the globe uses", () => {
  const full = { ...layer };
  it("accepts a complete layer and rejects one without attribution, title or tile url", () => {
    expect(isRegistry({ layers: [full] })).toBe(true);
    expect(isRegistry({ layers: [{ ...full, attribution: undefined }] })).toBe(false);
    expect(isRegistry({ layers: [{ ...full, title: 4 }] })).toBe(false);
    expect(isRegistry({ layers: [{ ...full, tiles: { ...full.tiles, url: 3 } }] })).toBe(false);
    expect(isRegistry({ layers: [{ ...full, lighting: "dusk" }] })).toBe(false);
    expect(isRegistry({ layers: [{ ...full, made_by: ["NOAA-20"] }] })).toBe(false);
    expect(isRegistry({ layers: [{ ...full, legend: { type: "classes", colormap: null, classes: [{ colour: "red", label: "x" }], gaps: null, typical: false } }] })).toBe(false);
    expect(isRegistry({ layers: [{ ...full, tiles: { ...full.tiles, max_zoom: undefined } }] })).toBe(false);
  });
  it("rejects a layer without a known category, since the drawer and the plate are arranged by it", () => {
    expect(isRegistry({ layers: [{ ...full, category: undefined }] })).toBe(false);
    expect(isRegistry({ layers: [{ ...full, category: "decoration" }] })).toBe(false);
  });
  it("rejects a daily layer without its lag", () => {
    const daily = { ...full, data_date: null, tiles: { ...full.tiles, temporal: "daily", lag_days: undefined } };
    expect(isRegistry({ layers: [daily] })).toBe(false);
  });
  it("accepts the compiled elements and rejects a satellite without its swath or orbit", async () => {
    const { isElements } = await import("./data");
    const elements = JSON.parse(readFileSync(join(here, "..", "..", "public", "data", "elements.json"), "utf8"));
    expect(isElements(elements)).toBe(true);
    const sat = elements.satellites[0];
    expect(isElements({ ...elements, satellites: [{ ...sat, swath: undefined }] })).toBe(false);
    expect(isElements({ ...elements, satellites: [{ ...sat, omm: "x" }] })).toBe(false);
    // A satellite CelesTrak did not return is published with no elements: listed, not drawn, never fatal.
    expect(isElements({ ...elements, satellites: [{ ...sat, omm: null, epoch: null, missing_elements: true }] })).toBe(true);
    expect(isElements({ ...elements, satellites: [{ ...sat, draws_footprint: "yes" }] })).toBe(false);
    expect(isElements({ ...elements, satellites: [{ ...sat, group: "other" }] })).toBe(false);
    expect(isElements({ ...elements, satellites: [{ ...sat, swath: { ...sat.swath, sees: undefined } }] })).toBe(false);
    expect(isElements({ ...elements, error_model: { ...elements.error_model, growth_km_per_day: undefined } })).toBe(false);
  });
});

describe("loading a data file", () => {
  afterEach(() => vi.unstubAllGlobals());
  const answer = (status: number, body: unknown) => vi.fn(async () => ({ ok: status < 400, status, json: async () => body }));
  it("returns the body when it has the expected shape", async () => {
    vi.stubGlobal("fetch", answer(200, { a: 1 }));
    await expect(fetchJson("data/x.json", isAnyObject)).resolves.toEqual({ a: 1 });
  });
  it("names the HTTP status, and refuses a body of the wrong shape", async () => {
    vi.stubGlobal("fetch", answer(404, {}));
    await expect(fetchJson("data/x.json", isAnyObject)).rejects.toThrow("data/x.json: HTTP 404");
    vi.stubGlobal("fetch", answer(200, { layers: "nope" }));
    await expect(fetchJson("data/layers.json", isRegistry)).rejects.toThrow("unexpected shape");
  });
});
