// The ArcGIS key a site may be built with (VITE_ARCGIS_API_KEY, read once by vite.config.ts), and what it changes: a
// registry row that states ``with_key`` (the close-up detail) is then asked at that address, with the words that are
// true of it. Without a key nothing changes. The key is no secret: a browser must send it, so anyone can read it.

import type { LayerRegistry } from "../lib/types";

/** Where Esri is asked for the close-up, for About's privacy note (the addresses themselves are in the registry). */
export const esriHost = (key: string | null): string => (key ? "ibasemaps-api.arcgis.com" : "server.arcgisonline.com");

/** The key to build with, or null. GitHub gives a variable that is not set as an empty text, which is no key. A value
 * that was plainly pasted wrong stops the build, without being repeated in its log. */
export function arcgisKey(env: Readonly<Record<string, string | undefined>>): string | null {
  const key = env.VITE_ARCGIS_API_KEY?.trim();
  if (!key) return null;
  if (/[\s"'`<>{}]/.test(key)) throw new Error("VITE_ARCGIS_API_KEY holds a space, a quote or a bracket: it is not an ArcGIS key");
  return key;
}

/** The registry as a site built with ``key`` asks for it. */
export function withKey(registry: LayerRegistry, key: string | null): LayerRegistry {
  if (!key) return registry;
  const layers = registry.layers.map((l) => (l.with_key
    ? { ...l, caveat: l.with_key.caveat, tiles: { ...l.tiles, url: l.with_key.url.replace("{key}", () => encodeURIComponent(key)) } }
    : l));
  return { ...registry, layers };
}
