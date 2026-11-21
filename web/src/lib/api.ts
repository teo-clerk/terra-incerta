// The optional observatory API (docs/08 §5). Without VITE_API_URL the static site says plainly which
// sections are offline instead of pretending; with it, every response is shape-checked before use.

import type { DossierSection } from "./types";

const API_URL: string | undefined = import.meta.env.VITE_API_URL || undefined;
const TIMEOUT_MS = 8_000;

export const apiAvailable = (): boolean => Boolean(API_URL);

const isSection = (v: unknown): v is DossierSection => {
  if (typeof v !== "object" || v === null) return false;
  const s = v as Record<string, unknown>;
  return typeof s.key === "string" && typeof s.title === "string" && typeof s.abstained === "boolean" &&
    typeof s.origin === "string" && typeof s.source === "string";
};

/** Coordinates are rounded to 0.01° (about 1 km) before they leave the browser. */
export const roundCoord = (value: number): number => Math.round(value * 100) / 100;

export async function fetchDossier(lat: number, lon: number, signal: AbortSignal): Promise<DossierSection[]> {
  if (!API_URL) throw new Error("API not configured");
  const url = new URL("dossier", API_URL.endsWith("/") ? API_URL : `${API_URL}/`);
  url.searchParams.set("lat", String(roundCoord(lat)));
  url.searchParams.set("lon", String(roundCoord(lon)));
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const response = await fetch(url, { signal: AbortSignal.any([signal, timeout]), credentials: "omit" });
  if (!response.ok) throw new Error(`the observatory API answered HTTP ${response.status}`);
  const body: unknown = await response.json();
  const data = (body as { success?: boolean; data?: { sections?: unknown } }).data;
  if (!data || !Array.isArray(data.sections) || !data.sections.every(isSection)) {
    throw new Error("the observatory API returned an unexpected shape");
  }
  return data.sections;
}
