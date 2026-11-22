import { UrlTemplateImageryProvider } from "@cesium/engine";
import { expect, it, vi } from "vitest";
import { allowAsking } from "../layers/ask";
import type { Layer } from "../lib/types";
import { imageryLayerFor } from "./cesium";
import { applyLook, switchedOn } from "./useImagery";

// The gate where the picture's provider is made (layers/ask.ts): whatever turns a layer from a new host on (its
// switch, a held layer, a story), the provider asks the host for nothing until the visitor has pressed the switch.

const METEOSAT = {
  id: "meteosat", title: "M", ask_first: true, origin: "official", kind: "observation", category: "overlay",
  producer: "P", licence: "CC BY 4.0", attribution: "EUMETSAT Meteosat product {year}", opacity: 0.85,
  lighting: "any", made_by: [], resolution_m: 1000, legend: null,
  tiles: {
    type: "wms", url: "https://view.eumetsat.int/ows?BBOX={westProjected},{southProjected},{eastProjected},{northProjected}&TIME={time}",
    min_zoom: 0, max_zoom: 7, tile_size: 256, temporal: "subdaily", lag_days: 1, step_minutes: 10, lag_minutes: 35, max_age_minutes: 180,
  },
} as unknown as Layer;

it("keeps a layer from a new host hidden while switched on by anything but its press, so nothing retries its tiles", () => {
  const layer = imageryLayerFor({ ...METEOSAT, id: "hidden-until-pressed", tiles: { ...METEOSAT.tiles, url: "https://other.example.org/ows?BBOX={westProjected},{southProjected},{eastProjected},{northProjected}&TIME={time}" } }, "2026-11-22T12:00:00Z");
  if (!layer) throw new Error("no imagery layer");
  const on = { enabled: { "hidden-until-pressed": true }, opacity: {}, heightKm: 20_000 };
  const target = { ...METEOSAT, id: "hidden-until-pressed", tiles: { ...METEOSAT.tiles, url: "https://other.example.org/ows" } } as Layer;
  applyLook(layer, target, on);
  expect(layer.show).toBe(false);
  allowAsking(target);
  applyLook(layer, target, on);
  expect(layer.show).toBe(true);
});

it("asks a new host for no tile before the visitor turns its layer on, then passes each request through", () => {
  const request = vi.spyOn(UrlTemplateImageryProvider.prototype, "requestImage").mockReturnValue(undefined);
  const layer = imageryLayerFor(METEOSAT, "2027-01-01T00:00:00Z");
  if (!layer) throw new Error("no imagery layer");
  const provider = layer.imageryProvider;
  expect(provider.requestImage(0, 0, 1)).toBeUndefined();
  expect(request).not.toHaveBeenCalled();
  allowAsking(METEOSAT);
  provider.requestImage(1, 0, 1);
  expect(request).toHaveBeenCalledTimes(1);
  // EUMETSAT's credit carries the year of the frame shown.
  expect(provider.credit.html).toBe("EUMETSAT Meteosat product 2027");
  request.mockRestore();
});

it("counts a layer as switched on for stepping its frames only once its switch is on and its host may be asked", () => {
  const target = { ...METEOSAT, id: "stepped-when-asked", tiles: { ...METEOSAT.tiles, url: "https://stepped.example.org/ows" } } as Layer;
  const look = (on: boolean) => ({ enabled: { "stepped-when-asked": on }, opacity: {}, heightKm: 20_000 });
  expect(switchedOn(target, look(false))).toBe(false);
  expect(switchedOn(target, look(true))).toBe(false);
  allowAsking(target);
  expect(switchedOn(target, look(true))).toBe(true);
  expect(switchedOn(target, look(false))).toBe(false);
});
