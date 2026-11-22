// The picture's numbers in words, kept apart from the card so they are tested.

import { BOX_KM, WIDE_KM } from "./stac";
import { ndvi, reflectance, SCL_WORDS, type Mode } from "./bands";
import { NO_EVIDENCE } from "./choose";
import { FIRST_BURNED, nbr, NO_EVIDENCE_HERE, NOT_MEASURED, SEVERITY, shareKm2, verdict, type SeverityCounts } from "./severity";
import type { AssetRole } from "./stac";
import type { SceneReading } from "./tiles";

/** Bytes as people read them: "420 kB", "3.6 MB", "1.2 GB" (powers of 1000, as the Network panel shows). */
export function sizeText(bytes: number): string {
  if (bytes < 1e3) return `${bytes} B`;
  if (bytes < 1e6) return `${Math.round(bytes / 1e3)} kB`;
  if (bytes < 1e9) return `${(bytes / 1e6).toFixed(bytes < 1e7 ? 1 : 0)} MB`;
  return `${(bytes / 1e9).toFixed(1)} GB`;
}

/** A share as a whole percentage that never rounds a little cloud away (99.6 % clear is "99 %", not "100 %"). */
export function percentText(share: number): string {
  const p = share * 100;
  return `${p >= 99 && p < 100 ? 99 : Math.round(p)} %`;
}

/** The finest detail drawn so far: the overview's pixel size, against the data's own. */
export function servedText(finestM: number | null, nativeM: number): string | null {
  if (finestM === null) return null;
  if (finestM <= nativeM * 1.01) return `finest drawn so far: the full ${nativeM} m pixels`;
  return `finest drawn so far: ${Math.round(finestM)} m averages of the ${nativeM} m pixels (zoom in for more)`;
}

const range = (a: number, b: number, pos: string, neg: string) =>
  a >= 0 ? `${a.toFixed(2)}–${b.toFixed(2)}° ${pos}` : b <= 0 ? `${(-b).toFixed(2)}–${(-a).toFixed(2)}° ${neg}` : `${(-a).toFixed(2)}° ${neg}–${b.toFixed(2)}° ${pos}`;

/** The box a search sends, as a reader can check it: "41.80–42.00° N, 12.35–12.65° E". */
/** The box each place sends, as the privacy line says it: the wider view's for the one place widened. */
export function boxSentText(wide: boolean): string {
  return `a box about ${BOX_KM} km across${wide ? ` (${WIDE_KM} km for this one, widened)` : ""}`;
}

export function boxText(r: { west: number; south: number; east: number; north: number }): string {
  // Over the date line the box runs on past 180°: from east of it to west of it.
  const lon = r.east > 180 ? `${r.west.toFixed(2)}° E–${(360 - r.east).toFixed(2)}° W` : range(r.west, r.east, "E", "W");
  return `${range(r.south, r.north, "N", "S")}, ${lon}`;
}

type Scaling = Partial<Record<AssetRole, { scale: number; offset: number }>>;

const two = (v: number) => v.toFixed(2).replace("-", "−");
const NOT_READ = "Not read yet at this point: zoom in or wait";
const NO_DATA = "No data here in this scene";

/** A class's name as a reading gives it: "High severity", "Unburned". */
export const severityName = (i: number) => `${SEVERITY[i].label}${i >= FIRST_BURNED ? " severity" : ""}`;

type BurnRead = { cls: number; empty: boolean; ratio: number | null };

function burnRead(r: SceneReading, bands: Scaling): BurnRead | null {
  const cls = r.values.scl?.[0], n = r.values.nir08?.[0], s = r.values.swir22?.[0];
  if (cls === undefined || n === undefined || s === undefined) return null;
  const empty = cls === (r.nodata.scl ?? 0) || n === (r.nodata.nir08 ?? 0) || s === (r.nodata.swir22 ?? 0);
  const refl = (dn: number, role: AssetRole) => reflectance(dn, bands[role]?.scale ?? 1, bands[role]?.offset ?? 0);
  return { cls, empty, ratio: nbr(refl(n, "nir08"), refl(s, "swir22")) };
}

/** The drop in burn ratio under the cursor, its class, or which picture says nothing there. */
function severityText(after: SceneReading, bands: Scaling, prior?: { reading: SceneReading; bands: Scaling }): string {
  const a = burnRead(after, bands), b = prior ? burnRead(prior.reading, prior.bands) : null;
  if (!a || !b) return NOT_READ;
  if (a.empty || b.empty) return NO_DATA;
  const v = verdict(b.cls, a.cls, b.ratio, a.ratio);
  const which = (inBefore: boolean) => (inBefore ? `${SCL_WORDS[b.cls]} in the picture before` : `${SCL_WORDS[a.cls]} in the picture after`);
  if (v === NO_EVIDENCE_HERE) return `No reading: ${which(NO_EVIDENCE.has(b.cls))}`;
  if (v === NOT_MEASURED) {
    if (a.ratio === null || b.ratio === null) return "Too dark to read here (deep shadow or still water)";
    return `Not measured here: ${which(b.cls === 0 || b.cls === 6 || b.cls === 11)}`;
  }
  const pixel = `${Math.round(Math.max(after.resM.nir08 ?? 0, after.resM.swir22 ?? 0))} m pixel`;
  return `dNBR ${two((b.ratio as number) - (a.ratio as number))} · ${severityName(v)} · ${pixel}`;
}

/** The value under the cursor in words: the index or reflectances, the pixel size they were read at, and what the
 * scene's own mask calls the ground there. Severity also needs the reading from the picture before. */
export function readingText(mode: Mode, r: SceneReading, bands: Scaling, prior?: { reading: SceneReading; bands: Scaling }): string {
  if (mode === "severity") return severityText(r, bands, prior);
  const cls = r.values.scl?.[0];
  const noMask = cls !== undefined && cls === (r.nodata.scl ?? 0);
  const mask = cls === undefined ? "" : `${SCL_WORDS[cls] ?? `class ${cls}`}, by the scene's mask`;
  if (mode === "true") {
    if (cls === undefined) return NOT_READ;
    return noMask ? NO_DATA : `The scene's mask: ${SCL_WORDS[cls] ?? `class ${cls}`} (${Math.round(r.resM.scl ?? 0)} m mask pixel)`;
  }
  const roles: AssetRole[] = mode === "vegetation" ? ["red", "nir"] : ["swir22", "nir08", "red"];
  const dns = roles.map((role) => r.values[role]?.[0]);
  if (dns.some((d) => d === undefined)) return NOT_READ;
  if (dns.some((d, i) => d === (r.nodata[roles[i]] ?? 0)) || noMask) return NO_DATA;
  const refl = roles.map((role, i) => reflectance(dns[i] as number, bands[role]?.scale ?? 1, bands[role]?.offset ?? 0));
  const pixel = `${Math.round(Math.max(...roles.map((role) => r.resM[role] ?? 0)))} m pixel`;
  if (mode === "infrared") {
    return [`Reflectance: shortwave infrared ${two(refl[0])}`, `near-infrared ${two(refl[1])}`, `red ${two(refl[2])}`, pixel, ...(mask ? [mask] : [])].join(" · ");
  }
  if (cls !== undefined && NO_EVIDENCE.has(cls)) return `No reading: ${mask}`;
  const v = ndvi(refl[0], refl[1]);
  if (v === null) return `Too dark to read here (deep shadow or still water) · ${pixel}`;
  return [`NDVI ${two(v)}`, pixel, ...(mask ? [mask] : [])].join(" · ");
}

/** "4.6 MB streamed out of 290 MB in 2 files · 19 tiles drawn in your browser". */
export function meterText(bytes: number, files: readonly number[], tiles: number): string {
  const whole = files.reduce((a, b) => a + b, 0);
  const of = files.length === 0 || files.some((f) => f <= 0) ? ""
    : files.length === 1 ? ` out of a ${sizeText(whole)} file` : ` out of ${sizeText(whole)} in ${files.length} files`;
  return `${sizeText(bytes)} streamed${of} · ${tiles} ${tiles === 1 ? "tile" : "tiles"} drawn in your browser`;
}

const DAY_MS = 86_400_000;
const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/** "9 days apart: 6 days before the first report and 3 days after it." Whole UTC days between the dates. */
export function pairDatesText(before: Date, after: Date, firstReport: Date): string {
  const day = (d: Date) => Math.floor(d.getTime() / DAY_MS);
  const ahead = day(firstReport) - day(before), behind = day(after) - day(firstReport);
  return `${days(day(after) - day(before))} apart: ${days(ahead)} before the first report and ${behind === 0 ? "the same day" : `${days(behind)} after it`}.`;
}

/** The area of each class over the box, the burned classes first (worst first), then regrowth and unburned; empty
 * classes are left out. Square kilometres to one decimal under 10, whole above. */
export function areaRows(c: SeverityCounts, regionKm2: number): { label: string; index: number; km2: number }[] {
  const order = [...SEVERITY.keys()].slice(FIRST_BURNED).reverse().concat([...SEVERITY.keys()].slice(0, FIRST_BURNED).reverse());
  const round = (v: number) => (v < 10 ? Math.round(v * 10) / 10 : Math.round(v));
  return order.filter((i) => c.byClass[i] > 0).map((i) => ({ label: SEVERITY[i].label, index: i, km2: round(shareKm2(c.byClass[i], c, regionKm2)) }));
}

/** The pair's question, in the card's words; a story asks it again in the same words, since the yes is the same. */
export function pairAskText(box: string): string {
  return "Finds the newest clear Sentinel-2 picture since the fire was first reported, and the newest clear one of the same "
    + "tile from up to 60 days before it, and lays them side by side on the globe. Element 84 Earth Search receives a box "
    + `about 20 km across around its last report (${box}) and the two date ranges; it and Amazon's archive see your `
    + "IP address, as any site does, and the archive sees which parts of the pictures you look at.";
}

/** Why there is no pair: nothing listed since the first report, nothing clear since, or nothing clear before. */
export function pairNoneText(n: { missing: "before" | "after"; screened: number; listed: { before: number; after: number } }): string {
  // Nothing listed is a different answer from nothing clear: the archive has no picture of here since then at all.
  if (n.missing === "after" && n.listed.after === 0) {
    return "The Sentinel-2 archive lists no picture of here taken since the first report yet, so there is no picture after to "
      + "show. Passes reach the archive within a day or so; it may hold one later.";
  }
  return n.missing === "after"
    ? `No Sentinel-2 picture since the first report is clear enough here yet: ${n.listed.after} listed, ${n.screened} cloud `
      + "masks read. The mask calls thick smoke cloud, and a fire reported in the last few days may not have been passed over."
    : `No clear picture of the same tile from the 60 days before the first report (${n.listed.before} listed), so there is `
      + "nothing to compare the picture after with.";
}

/** Square kilometres as the card writes them. */
export const km2Text = (v: number) => `${v < 10 ? v.toFixed(1) : Math.round(v).toLocaleString("en-GB")} km²`;

/** Each view's name on the switch, and one line on what it shows and how. */
export const MODE_WORDS: Readonly<Record<Mode, { label: string; what: string }>> = {
  true: {
    label: "True colour",
    what: "Red, green and blue light (bands 4, 3 and 2) as your eye would see it, in 10 m pixels. Clouds are real and are not hidden.",
  },
  vegetation: {
    label: "Vegetation",
    what: "NDVI, from red and near-infrared light (bands 4 and 8) in 10 m pixels. Leaves reflect near-infrared strongly, so the greener, the denser the leaves. Hatched where the scene's own mask sees cloud, shadow or cirrus.",
  },
  infrared: {
    label: "Infrared",
    what: "Shortwave infrared, near-infrared and red (bands 12, 8A and 4) shown as red, green and blue, in 20 m pixels. Burn scars turn brown-red, plants green and water black; fire and hot lava glow orange. It sees through smoke, not cloud.",
  },
  severity: {
    label: "Burn severity",
    what: "How far the burn ratio of shortwave and near-infrared light (bands 12 and 8A) dropped between the picture before and the picture after, in 20 m pixels, sorted into Key and Benson's classes. Unburned ground is see-through; hatched where either picture's mask sees cloud, shadow or cirrus; water and snow are not measured.",
  },
};
