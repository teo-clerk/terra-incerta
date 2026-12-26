import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { LayerRegistry } from "../lib/types";
import { arcgisKey, esriHost, withKey } from "./arcgis";

const registry = JSON.parse(readFileSync("public/data/layers.json", "utf8")) as LayerRegistry;
const closeUp = (r: LayerRegistry) => r.layers.find((l) => l.id === "esri_world_imagery")!;
const KEY = "made-up_key.for-tests";

describe("the key a site is built with", () => {
  it("is none when the variable is absent, empty (GitHub's answer for one not set) or blank", () => {
    expect(arcgisKey({})).toBeNull();
    expect(arcgisKey({ VITE_ARCGIS_API_KEY: "" })).toBeNull();
    expect(arcgisKey({ VITE_ARCGIS_API_KEY: " \n" })).toBeNull();
  });

  it("is taken without the space a paste leaves round it", () => {
    expect(arcgisKey({ VITE_ARCGIS_API_KEY: ` ${KEY}\n` })).toBe(KEY);
  });

  it("stops the build when it was pasted wrong, without repeating it", () => {
    for (const wrong of [`"${KEY}"`, `${KEY} ${KEY}`, `<${KEY}>`, "{key}"]) {
      expect(() => arcgisKey({ VITE_ARCGIS_API_KEY: wrong })).toThrow("VITE_ARCGIS_API_KEY");
      try { arcgisKey({ VITE_ARCGIS_API_KEY: wrong }); } catch (e) { expect(String(e)).not.toContain(KEY); }
    }
  });
});

describe("the registry a site asks from", () => {
  it("is the compiled one without a key, which says the close-up is asked without an account", () => {
    expect(withKey(registry, null)).toBe(registry);
    expect(new URL(closeUp(registry).tiles.url!).host).toBe(esriHost(null));
    expect(closeUp(registry).tiles.url).not.toMatch(/token|\{key\}/);
    expect(closeUp(registry).caveat).toContain("which this site does not use");
  });

  it("with a key asks Esri's address for accounts, the key as its token and nowhere else, and says so", () => {
    const keyed = withKey(registry, KEY);
    const url = new URL(closeUp(keyed).tiles.url!);
    expect(url.host).toBe(esriHost(KEY));
    expect([...url.searchParams]).toEqual([["token", KEY]]);
    expect(decodeURIComponent(url.pathname)).toMatch(/\/World_Imagery\/MapServer\/tile\/\{z\}\/\{y\}\/\{x\}$/);
    expect(closeUp(keyed).caveat).toContain("with the key of an ArcGIS account");
    expect(closeUp(keyed).caveat).not.toContain("which this site does not use");
    expect(JSON.stringify(keyed).split(KEY)).toHaveLength(2);
  });

  it("changes no other row, nor the file it was read from", () => {
    const before = JSON.stringify(registry);
    const keyed = withKey(registry, KEY);
    expect(keyed.layers.filter((l, i) => l !== registry.layers[i]).map((l) => l.id)).toEqual(["esri_world_imagery"]);
    expect(JSON.stringify(registry)).toBe(before);
  });

  it("keeps a key's odd characters from changing the address", () => {
    const url = new URL(closeUp(withKey(registry, "a&b=$&c#d")).tiles.url!);
    expect(url.searchParams.get("token")).toBe("a&b=$&c#d");
    expect(url.hash).toBe("");
  });
});
