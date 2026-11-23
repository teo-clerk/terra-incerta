// Street photos near a point (fusion phase 8, stage 3): one search of Panoramax's federation catalogue, asked only by
// the point card's press for that point, as the privacy review sets out (docs/plans/2026-11-fusion-phase8.md). The
// point goes out rounded to 4 decimals with a 40 m reach; no cookie, no referrer, nothing cached; the answer is
// capped while it arrives and checked before anything in it is used. New code: God's Eye View's street-level layer
// gave the idea only.

import { readAtMost } from "../lib/http";
import { instanceOf, isPhotoId, otherInstanceHost, pictureAddress, viewerLink, type Instance } from "./instances";

export const SEARCH_URL = "https://api.panoramax.xyz/api/search";
export const REACH_M = 40;
/** Twelve photos are about 75 kB; this is three times that. */
export const MAX_ANSWER_BYTES = 256 * 1024;
const LIMIT = 12;
const MAX_SHOWN = 6;
const MAX_LISTED = 6;
/** Farther than this from the point, a photo is not believed to be one the search found. */
const FARTHEST_M = REACH_M + 10;
const NAME_LEN = 60;
const MAX_AUTHORS = 3;
const LICENCE_ID = /^[A-Za-z0-9.+-]{1,40}$/;
/** Control, format (invisible or direction-changing), private, unassigned and separator characters, or a pile of
 * three combining marks: a name with any of them is dropped whole. */
const CONTROL = /[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Cs}\p{Zl}\p{Zp}]|\p{M}{3,}/u;
const OLDEST_MS = Date.parse("2000-01-01T00:00:00Z");
const DAY_MS = 86_400_000;

/** The licences this site can name and link (links shown to the visitor, not fetched). A photo under any other is
 * listed, not shown. */
const LICENCES: Record<string, { name: string; url: string }> = {
  "etalab-2.0": { name: "Licence Ouverte 2.0 (Etalab)", url: "https://alliance.numerique.gouv.fr/licence-ouverte-open-licence/" }, // not fetched
  "CC-BY-SA-4.0": { name: "CC BY-SA 4.0", url: "https://creativecommons.org/licenses/by-sa/4.0/" }, // not fetched
  "CC-BY-4.0": { name: "CC BY 4.0", url: "https://creativecommons.org/licenses/by/4.0/" }, // not fetched
  "CC0-1.0": { name: "CC0 1.0", url: "https://creativecommons.org/publicdomain/zero/1.0/" }, // not fetched
};

export interface Licence { id: string; name: string; url: string | null }

export interface StreetPhoto {
  id: string;
  distanceM: number;
  takenMs: number | null;
  headingDeg: number | null;
  is360: boolean;
  licence: Licence;
  authors: string[];
  moreAuthors: number;
  /** The instance's host, when its address is a plain https origin. */
  instanceHost: string | null;
  /** Set only for a shown instance whose pictures the answer puts exactly where the instance keeps them. */
  pictures: { thumb: string; sd: string; instance: Instance } | null;
  /** The photo on its instance's viewer, or null when the instance's address is not a plain one. */
  page: string | null;
}

export interface Found {
  /** Photos whose pictures this site shows, nearest first. */
  shown: StreetPhoto[];
  /** Photos given as a line with a link, their pictures not loaded. */
  listed: StreetPhoto[];
  /** Photos kept, one per pass, before the caps. */
  total: number;
}

export function searchUrl(lat: number, lon: number): string {
  return `${SEARCH_URL}?place_position=${lon.toFixed(4)},${lat.toFixed(4)}&place_distance=0-${REACH_M}&limit=${LIMIT}`;
}

/** The catalogue's answer, read as JSON: a refusal or an unreadable answer is said in words. */
export async function searchPhotos(lat: number, lon: number, signal: AbortSignal): Promise<unknown> {
  // A redirect is refused: after one, CSP stops checking the path, so the exact search path would no longer hold.
  const response = await fetch(searchUrl(lat, lon), { signal, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store", redirect: "error" });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`Panoramax answered ${response.status}.`);
  }
  const bytes = await readAtMost(response, MAX_ANSWER_BYTES, "Panoramax's answer");
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  } catch {
    throw new Error("Panoramax's answer could not be read.");
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Metres between two nearby points (an equirectangular step, ample within 50 m). */
function metresBetween(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const k = Math.cos(((lat1 + lat2) / 2) * (Math.PI / 180));
  return Math.hypot((lon2 - lon1) * k, lat2 - lat1) * 111_195;
}

function licenceOf(v: unknown): Licence {
  if (typeof v !== "string" || !LICENCE_ID.test(v)) return { id: "", name: "not given", url: null };
  const known = LICENCES[v];
  return known ? { id: v, ...known } : { id: v, name: v, url: null };
}

/** Display names only: plain text, cut to 60 characters, each once whatever its case, three at most. */
function authorsOf(providers: unknown): { authors: string[]; more: number } {
  const names: string[] = [];
  for (const p of Array.isArray(providers) ? providers : []) {
    const raw = isRecord(p) && typeof p.name === "string" ? p.name : "";
    if (CONTROL.test(raw)) continue;
    const name = [...raw.trim()].slice(0, NAME_LEN).join("").trim();
    if (name && !names.some((n) => n.toLowerCase() === name.toLowerCase())) names.push(name);
  }
  return { authors: names.slice(0, MAX_AUTHORS), more: Math.max(0, names.length - MAX_AUTHORS) };
}

function takenOf(v: unknown, nowMs: number): number | null {
  const ms = typeof v === "string" ? Date.parse(v) : Number.NaN;
  return Number.isFinite(ms) && ms >= OLDEST_MS && ms <= nowMs + DAY_MS ? ms : null;
}

const viaOf = (links: unknown): unknown =>
  (Array.isArray(links) ? links : []).find((l) => isRecord(l) && l.rel === "via")?.href;

const hrefOf = (assets: unknown, size: string): unknown => (isRecord(assets) && isRecord(assets[size]) ? assets[size].href : undefined);

/** Where a shown instance's pictures are, when the answer puts them exactly there; null otherwise. */
function picturesOf(instance: Instance | null, id: string, f: Record<string, unknown>, licence: Licence, authors: string[]): StreetPhoto["pictures"] {
  if (!instance || !LICENCES[licence.id] || authors.length === 0) return null;
  const thumb = pictureAddress(instance, id, "thumb");
  const sd = pictureAddress(instance, id, "sd");
  if (!thumb || !sd || hrefOf(f.assets, "thumb") !== thumb || hrefOf(f.assets, "sd") !== sd) return null;
  return { thumb, sd, instance };
}

function photoOf(f: unknown, lat: number, lon: number, nowMs: number): (StreetPhoto & { pass: string }) | null {
  if (!isRecord(f) || !isPhotoId(f.id) || !isRecord(f.geometry) || !isRecord(f.properties)) return null;
  const at = f.geometry.coordinates;
  if (f.geometry.type !== "Point" || !Array.isArray(at) || !finite(at[0]) || !finite(at[1])) return null;
  const distanceM = metresBetween(lat, lon, at[1], at[0]);
  if (!(distanceM <= FARTHEST_M)) return null;
  const props = f.properties;
  const licence = licenceOf(props.license);
  const { authors, more } = authorsOf(f.providers);
  const via = viaOf(f.links);
  const instance = instanceOf(via);
  const heading = props["view:azimuth"];
  const inner = props["pers:interior_orientation"];
  const host = instance ? new URL(instance.via).hostname : otherInstanceHost(via);
  return {
    id: f.id,
    pass: typeof f.collection === "string" && f.collection ? f.collection : f.id,
    distanceM,
    takenMs: takenOf(props.datetime, nowMs),
    headingDeg: finite(heading) && heading >= 0 && heading <= 360 ? heading % 360 : null,
    is360: isRecord(inner) && inner.field_of_view === 360,
    licence,
    authors,
    moreAuthors: more,
    instanceHost: host,
    pictures: picturesOf(instance, f.id, f, licence, authors),
    page: instance ? viewerLink(instance.viewer, f.id) : host ? viewerLink(`https://${host}`, f.id) : null, // a link, not fetched
  };
}

/** The photos in the catalogue's answer: checked, one per pass (the nearest), nearest first, shown or listed. */
export function photosOf(answer: unknown, lat: number, lon: number, nowMs: number): Found {
  const features = isRecord(answer) ? answer.features : undefined;
  if (!Array.isArray(features)) throw new Error("Panoramax's answer could not be read.");
  const byPass = new Map<string, StreetPhoto & { pass: string }>();
  for (const f of features) {
    const p = photoOf(f, lat, lon, nowMs);
    const kept = p ? byPass.get(p.pass) : undefined;
    if (p && (!kept || p.distanceM < kept.distanceM)) byPass.set(p.pass, p);
  }
  const kept = [...byPass.values()].sort((a, b) => a.distanceM - b.distanceM).map(({ pass: _pass, ...p }) => p);
  return {
    shown: kept.filter((p) => p.pictures).slice(0, MAX_SHOWN),
    listed: kept.filter((p) => !p.pictures).slice(0, MAX_LISTED),
    total: kept.length,
  };
}
