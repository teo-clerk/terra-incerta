import { readFileSync } from "node:fs";
import { DiscardMissingTileImagePolicy, Resource } from "@cesium/engine";
import { describe, expect, it, vi } from "vitest";
import type { Layer } from "../lib/types";
import { imageryLayerFor } from "./cesium";
import { DETAIL_BASE, DETAIL_FULL_KM, DETAIL_LAYER, detailFade, detailLeads, detailStrength } from "./detail";
import { nowShowing } from "./hooks";
import { applyLook } from "./useImagery";

// The close-up detail (Esri World Imagery) over the compiled registry: when it comes in, and that it only ever covers
// the Sentinel-2 mosaic, never a picture or a map the visitor chose instead.

const { layers } = JSON.parse(readFileSync("public/data/layers.json", "utf8")) as { layers: Layer[] };
const row = (id: string): Layer => {
  const found = layers.find((l) => l.id === id);
  if (!found) throw new Error(`no layer ${id}`);
  return found;
};
/** The switches as the page opens, with some changed. */
const switches = (changed: Record<string, boolean> = {}) => ({ ...Object.fromEntries(layers.map((l) => [l.id, l.default_on])), ...changed });
const strength = (heightKm: number, changed: Record<string, boolean> = {}, opacity: Record<string, number> = {}) =>
  detailStrength(layers, { enabled: switches(changed), opacity, heightKm });
const CLOSE_KM = 2;

describe("coming close over the mosaic", () => {
  it("brings the close-up in from twice its full height, halfway between, and whole below it", () => {
    expect(DETAIL_FULL_KM).toBe(8);
    expect(detailFade(20_000)).toBe(0);
    expect(detailFade(16)).toBe(0);
    expect(detailFade(12)).toBeCloseTo(0.5);
    expect(detailFade(8)).toBe(1);
    expect(detailFade(0.15)).toBe(1);
  });

  it("is on by default, and drawn only close in", () => {
    expect(row(DETAIL_LAYER).default_on).toBe(true);
    expect(strength(20_000)).toBe(0);
    expect(strength(CLOSE_KM)).toBe(1);
  });

  it("is drawn just over the mosaic, so any other picture or map stays above it", () => {
    const ids = layers.map((l) => l.id);
    expect(ids.indexOf(DETAIL_LAYER)).toBe(ids.indexOf(DETAIL_BASE) + 1);
  });
});

describe("only over the mosaic", () => {
  it("stays away when its own switch or the mosaic's is off", () => {
    expect(strength(CLOSE_KM, { [DETAIL_LAYER]: false })).toBe(0);
    expect(strength(CLOSE_KM, { [DETAIL_BASE]: false })).toBe(0);
  });

  it("is off with its own opacity at nothing, so Esri is neither asked nor credited", () => {
    expect(strength(CLOSE_KM, {}, { [DETAIL_LAYER]: 0 })).toBe(0);
    // Above nothing, its own opacity is applied where it is drawn (useImagery), not here.
    expect(strength(CLOSE_KM, {}, { [DETAIL_LAYER]: 0.5 })).toBe(1);
  });

  it("does not cover another picture or the street map the visitor switched on", () => {
    expect(strength(CLOSE_KM, { s2_cloudless_2017: true })).toBe(0);
    expect(strength(CLOSE_KM, { osm_reference: true })).toBe(0);
  });

  it("is not held back by a picture that has faded out at this height, or slid to nothing", () => {
    expect(switches().viirs_true_colour).toBe(true);
    expect(strength(CLOSE_KM, { viirs_false_colour: true })).toBe(1);
    expect(strength(CLOSE_KM, { osm_reference: true }, { osm_reference: 0 })).toBe(1);
  });

  it("stays under what is read on top, and under names and borders", () => {
    expect(strength(CLOSE_KM, { worldcover_2021: true, natural_earth_names: true })).toBe(1);
  });

  it("dims with the mosaic's opacity", () => {
    expect(strength(CLOSE_KM, {}, { [DETAIL_BASE]: 0.4 })).toBeCloseTo(0.4);
    expect(strength(CLOSE_KM, {}, { [DETAIL_BASE]: 0 })).toBe(0);
  });
});

describe("what the globe is told", () => {
  const made = () => {
    const il = imageryLayerFor(row(DETAIL_LAYER), "2026-12-25");
    if (!il) throw new Error("no imagery layer");
    return il;
  };

  it("shows the imagery layer, and so asks for its tiles, only once the close-up has any strength", () => {
    const il = made();
    const look = { enabled: switches(), opacity: {}, heightKm: CLOSE_KM };
    applyLook(il, row(DETAIL_LAYER), look);
    expect(il.show).toBe(false);
    applyLook(il, row(DETAIL_LAYER), { ...look, detail: 0.5 });
    expect(il.show).toBe(true);
    expect(il.alpha).toBeCloseTo(0.5);
  });

  it("asks Esri for nothing until a first tile has arrived", () => {
    const fetched = vi.spyOn(Resource.prototype, "fetchImage").mockReturnValue(new Promise(() => {}));
    const provider = made().imageryProvider;
    expect(fetched).not.toHaveBeenCalled();
    // The first tile's arrival is what asks whether it is a no-data picture: then the reference one is fetched.
    expect(provider.tileDiscardPolicy.isReady()).toBe(false);
    expect(provider.tileDiscardPolicy.isReady()).toBe(false);
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(provider.tileDiscardPolicy).not.toBeInstanceOf(DiscardMissingTileImagePolicy);
    fetched.mockRestore();
  });

  it("credits Esri on screen, and tells the page, from the first picture kept; not for a refusal, which is words with status 200, nor for a picture of no data", async () => {
    const onTile = vi.fn();
    const provider = imageryLayerFor(row(DETAIL_LAYER), "2026-12-25", onTile)!.imageryProvider;
    const answer = vi.spyOn(Resource.prototype, "fetchImage");
    answer.mockReturnValue(Promise.reject(new Error("The source image could not be decoded.")));
    await expect(provider.requestImage(0, 0, 1)).rejects.toThrow("decoded");
    expect(onTile).not.toHaveBeenCalled();
    expect(provider.credit).toBeUndefined();
    answer.mockReturnValue(Promise.resolve({} as ImageBitmap));
    const image = (await provider.requestImage(0, 0, 1)) as HTMLImageElement;
    provider.tileDiscardPolicy.isReady();
    // It has come, but may be Esri's "no data" picture, which is dropped: Cesium asks before it draws a tile.
    const drop = vi.spyOn(DiscardMissingTileImagePolicy.prototype, "shouldDiscardImage").mockReturnValue(true);
    expect(provider.tileDiscardPolicy.shouldDiscardImage(image)).toBe(true);
    expect(onTile).not.toHaveBeenCalled();
    expect(provider.credit).toBeUndefined();
    drop.mockReturnValue(false);
    expect(provider.tileDiscardPolicy.shouldDiscardImage(image)).toBe(false);
    drop.mockRestore();
    expect(onTile).toHaveBeenCalledTimes(1);
    expect(provider.credit.showOnScreen).toBe(true);
    expect(provider.credit.html).toContain("Powered by Esri");
    expect(provider.credit.html).toContain("Esri, Vantor, Earthstar Geographics, and the GIS User Community");
    answer.mockRestore();
  });

  it("asks for the no-data picture again when a request for it is lost, a few times only", async () => {
    vi.useFakeTimers();
    const asked: Resource[] = [];
    const fetched = vi.spyOn(Resource.prototype, "fetchImage").mockImplementation(function (this: Resource) {
      asked.push(this);
      return new Promise(() => {});
    });
    made().imageryProvider.tileDiscardPolicy.isReady();
    const [reference] = asked;
    expect(reference.retryAttempts).toBe(3);
    const again = (reference as unknown as { retryOnError: (error: Error) => Promise<boolean> }).retryOnError(new Error("lost"));
    await vi.runAllTimersAsync();
    expect(await again).toBe(true);
    fetched.mockRestore();
    vi.useRealTimers();
  });

  it("leads the view, so is named, only while it covers more of the mosaic than not", () => {
    expect(detailLeads(1, CLOSE_KM, 1)).toBe(true);
    expect(detailLeads(1, 13, 1)).toBe(false);
    expect(detailLeads(1, CLOSE_KM, 0.2)).toBe(false);
    expect(detailLeads(0, CLOSE_KM, 1)).toBe(false);
  });

  it("names the close-up on the plate while it covers the mosaic, and the mosaic otherwise", () => {
    expect(nowShowing(layers, switches(), CLOSE_KM, false, true)?.id).toBe(DETAIL_LAYER);
    expect(nowShowing(layers, switches(), CLOSE_KM)?.id).toBe(DETAIL_BASE);
  });
});
