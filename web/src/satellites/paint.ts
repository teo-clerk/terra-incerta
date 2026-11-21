// Coverage paint: what each Sentinel has imaged over the last twelve hours, painted onto an equirectangular
// texture that is draped over the globe. Optical instruments paint white and only where the sun is up (no
// image at night); radar paints violet, day and night. Older strips fade, so the trail reads as recent history.
// Every strip obeys the same age gate as a drawn footprint (R3): no paint from elements past their limit.

import { channels, INK } from "../globe/ink";
import type { SatelliteRecord } from "../lib/types";
import { gate, MIN_SUN_ELEVATION_DEG, swathEdgesAt, type GroundPoint, type SwathSample, type Tracked } from "./orbit";
import { solarElevationDeg } from "./sun";

export const PAINT_WIDTH = 2048;
export const PAINT_HEIGHT = 1024;
export const STEP_MS = 20_000;
export const WINDOW_MS = 12 * 3_600_000;
/** Fading time: the last two or three passes read as stripes, older ones as a faint wash. */
const TAU_MS = 2.5 * 3_600_000;
const STRIP_SAMPLES = 15;
const WIDE_SWATH_KM = 800;
/** An atmosphere sounder's 2,600 km swath would cover the whole day side: it gets a track, not paint. */
const MAX_PAINTED_SWATH_KM = 2_000;
const REPAINT_MIN_WALL_MS = 250;
const RESET_GAP_MS = WINDOW_MS;

export type Ink = "optical" | "optical-wide" | "radar";

export const INK_RGB: Record<Ink, string> = {
  optical: channels(INK.optical),
  "optical-wide": channels(INK.optical),
  radar: channels(INK.radar),
};
const INK_ALPHA: Record<Ink, number> = { optical: 0.9, "optical-wide": 0.5, radar: 0.8 };
/** A 1,270 km swath covers the whole day side in a day: only its last few hours are painted. */
const WIDE_WINDOW_MS = 3 * 3_600_000;
const WIDE_TAU_MS = 1.2 * 3_600_000;

function swathWidthKm(record: SatelliteRecord): number {
  const s = record.swath;
  if (s.width_km) return s.width_km;
  return 0;
}

/** Which ink an instrument paints with, or null when it is not imaging or its swath is not paintable. */
export function inkFor(record: SatelliteRecord): Ink | null {
  // Partners are drawn with their tracks only: their wide strips would paint the whole sunlit globe.
  if (!record.draws_footprint || record.swath.kind === "track" || record.group === "partner") return null;
  const width = swathWidthKm(record);
  if (width > MAX_PAINTED_SWATH_KM) return null;
  if (!record.swath.daylight_only) return "radar";
  return width > WIDE_SWATH_KM ? "optical-wide" : "optical";
}

/** Equirectangular pixel position of a ground point on a canvas of ``w`` × ``h``. */
export function toPx(p: Pick<GroundPoint, "lat" | "lon">, w = PAINT_WIDTH, h = PAINT_HEIGHT): [number, number] {
  return [((p.lon + 180) / 360) * w, ((90 - p.lat) / 180) * h];
}

/** Longitudes made continuous (no jump over 180° between neighbours), and the shifts in degrees at which the
 * ring must also be drawn so a strip crossing the antimeridian appears on both edges of the texture. */
export function unwrapRing(lons: number[]): { lons: number[]; shifts: number[] } {
  const out: number[] = [];
  for (const lon of lons) {
    if (out.length === 0) { out.push(lon); continue; }
    let v = lon;
    const prev = out[out.length - 1];
    while (v - prev > 180) v -= 360;
    while (v - prev < -180) v += 360;
    out.push(v);
  }
  const shifts = [0];
  if (Math.max(...out) > 180) shifts.push(-360);
  if (Math.min(...out) < -180) shifts.push(360);
  return { lons: out, shifts };
}

/** Opacity of a strip whose newest sample is ``ageMs`` old: exponential fading, gone after the window. */
export const stripAlpha = (ageMs: number, ink: Ink = "optical"): number => {
  const [window, tau] = ink === "optical-wide" ? [WIDE_WINDOW_MS, WIDE_TAU_MS] : [WINDOW_MS, TAU_MS];
  return ageMs < 0 || ageMs > window ? 0 : Math.exp(-ageMs / tau);
};

/** One sample is paintable when the gate allows a footprint then and, for optical, the swath is in daylight. */
export function paintable(t: Tracked, sample: SwathSample, ink: Ink): boolean {
  if (!gate(t, new Date(sample.ms)).draw) return false;
  if (ink === "radar") return true;
  return solarElevationDeg(new Date(sample.ms), sample.centre.lat, sample.centre.lon) >= MIN_SUN_ELEVATION_DEG;
}

type Cached = { ms: number; sample: SwathSample | null };

interface Track {
  t: Tracked;
  ink: Ink;
  samples: Map<number, Cached>;
}

/** Keys (multiples of STEP_MS) of the samples a window ending at ``endMs`` needs. */
export function windowKeys(endMs: number): number[] {
  const last = Math.floor(endMs / STEP_MS);
  const first = Math.ceil((endMs - WINDOW_MS) / STEP_MS);
  const keys: number[] = [];
  for (let k = first; k <= last; k++) keys.push(k);
  return keys;
}

function hatch(doc: Document): CanvasPattern | string {
  const tile = doc.createElement("canvas");
  tile.width = tile.height = 8;
  const g = tile.getContext("2d");
  if (!g) return `rgb(${INK_RGB["optical-wide"]})`;
  g.strokeStyle = `rgb(${INK_RGB["optical-wide"]})`;
  g.lineWidth = 1.25;
  g.beginPath();
  g.moveTo(-2, 10); g.lineTo(10, -2);
  g.moveTo(-2, 2); g.lineTo(2, -2);
  g.moveTo(6, 10); g.lineTo(10, 6);
  g.stroke();
  const ctx = doc.createElement("canvas").getContext("2d");
  return ctx?.createPattern(tile, "repeat") ?? `rgb(${INK_RGB["optical-wide"]})`;
}

/** Keeps a per-satellite cache of swath samples and repaints the texture as the clock moves. Two canvases
 * alternate, because Cesium re-uploads an image material only when it is handed a different object. */
export class CoveragePainter {
  private readonly tracks: Track[];
  private readonly canvases: [HTMLCanvasElement, HTMLCanvasElement];
  private front = 0;
  private paintedAt = Number.NaN;
  /** Wall time of the last repaint; minus infinity so the very first update always paints. */
  private lastWall = Number.NEGATIVE_INFINITY;
  private dirty = true;
  /** The newest sample key for which the whole window has been computed. */
  private filledThrough = Number.NaN;
  private readonly hatchFill: CanvasPattern | string;

  constructor(sats: Tracked[], doc: Document = document) {
    this.tracks = sats.flatMap((t) => {
      const ink = inkFor(t.record);
      return ink ? [{ t, ink, samples: new Map<number, Cached>() }] : [];
    });
    const make = () => {
      const c = doc.createElement("canvas");
      c.width = PAINT_WIDTH;
      c.height = PAINT_HEIGHT;
      return c;
    };
    this.canvases = [make(), make()];
    this.hatchFill = hatch(doc);
  }

  get image(): HTMLCanvasElement {
    return this.canvases[this.front];
  }

  get isEmpty(): boolean {
    return this.tracks.length === 0;
  }

  /** Computes missing samples within ``budgetMs`` and repaints when due. Returns true when the image changed. */
  update(now: Date, budgetMs = 4, wallNow = performance.now()): boolean {
    const endMs = now.getTime();
    if (Number.isFinite(this.paintedAt) && Math.abs(endMs - this.paintedAt) > RESET_GAP_MS) {
      for (const tr of this.tracks) tr.samples.clear();
      this.filledThrough = Number.NaN;
    }
    const added = this.fill(endMs, budgetMs);
    const moved = !Number.isFinite(this.paintedAt) || Math.abs(endMs - this.paintedAt) >= STEP_MS;
    if (!(added || moved || this.dirty) || wallNow - this.lastWall < REPAINT_MIN_WALL_MS) return false;
    this.repaint(endMs);
    this.paintedAt = endMs;
    this.lastWall = wallNow;
    this.dirty = added;
    return true;
  }

  private fill(endMs: number, budgetMs: number): boolean {
    if (Math.floor(endMs / STEP_MS) === this.filledThrough) return false;
    const keys = windowKeys(endMs);
    const keep = new Set(keys);
    const started = performance.now();
    let added = false;
    for (const tr of this.tracks) {
      for (const k of tr.samples.keys()) if (!keep.has(k)) tr.samples.delete(k);
    }
    // Newest first, so the head of each trail appears before its tail.
    for (let i = keys.length - 1; i >= 0; i--) {
      for (const tr of this.tracks) {
        const k = keys[i];
        if (tr.samples.has(k)) continue;
        const ms = k * STEP_MS;
        const s = swathEdgesAt(tr.t, new Date(ms));
        tr.samples.set(k, { ms, sample: s && paintable(tr.t, s, tr.ink) ? s : null });
        added = true;
      }
      if (performance.now() - started > budgetMs) return added;
    }
    this.filledThrough = Math.floor(endMs / STEP_MS);
    return added;
  }

  private repaint(endMs: number): void {
    const back = 1 - this.front;
    const ctx = this.canvases[back].getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, PAINT_WIDTH, PAINT_HEIGHT);
    const keys = windowKeys(endMs);
    for (const tr of this.tracks) {
      ctx.fillStyle = tr.ink === "optical-wide" ? this.hatchFill : `rgb(${INK_RGB[tr.ink]})`;
      let strip: SwathSample[] = [];
      const flush = () => {
        if (strip.length >= 2) this.drawStrip(ctx, strip, endMs, tr.ink);
        strip = strip.length ? [strip[strip.length - 1]] : [];
      };
      for (const k of keys) {
        const c = tr.samples.get(k);
        if (!c || !c.sample) { flush(); strip = []; continue; }
        strip.push(c.sample);
        if (strip.length >= STRIP_SAMPLES) flush();
      }
      flush();
    }
    ctx.globalAlpha = 1;
    this.front = back;
  }

  private drawStrip(ctx: CanvasRenderingContext2D, strip: SwathSample[], endMs: number, ink: Ink): void {
    const alpha = stripAlpha(endMs - strip[strip.length - 1].ms, ink) * INK_ALPHA[ink];
    if (alpha <= 0.01) return;
    const ring = [...strip.map((s) => s.left), ...strip.map((s) => s.right).reverse()];
    const { lons, shifts } = unwrapRing(ring.map((p) => p.lon));
    ctx.globalAlpha = alpha;
    for (const shift of shifts) {
      ctx.beginPath();
      ring.forEach((p, i) => {
        const [x, y] = toPx({ lat: p.lat, lon: lons[i] + shift });
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.fill();
    }
  }
}
