import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { ElementsFile } from "../lib/types";
import { track, type Tracked } from "../satellites/orbit";
import { departures, instrumentLabel, instrumentText, issuedFrom, STATUS_TEXT, type Status } from "./departures";

const here = dirname(fileURLToPath(import.meta.url));
const elements: ElementsFile = JSON.parse(readFileSync(join(here, "..", "..", "public", "data", "elements.json"), "utf8"));
const sats = elements.satellites.map(track).filter((t): t is Tracked => t !== null);
const frascati = { lat: 41.83, lon: 12.67, heightKm: 0 };
const issued = issuedFrom(sats)!;

describe("the departures board for one place", () => {
  it("lists scheduled passes soonest first, then retired and testing satellites; never the altimeter", () => {
    const rows = departures(sats, frascati, issued, elements.error_model);
    const timed = rows.filter((r) => r.at);
    expect(timed.length).toBeGreaterThan(3);
    for (let i = 1; i < timed.length; i++) expect(timed[i].at!.getTime()).toBeGreaterThanOrEqual(timed[i - 1].at!.getTime());
    expect(rows.find((r) => r.satellite === "SENTINEL-1A")?.status).toBe("RETIRED");
    expect(rows.some((r) => r.satellite.startsWith("SENTINEL-6"))).toBe(false);
    expect(rows.every((r) => r.status !== "CANCELLED")).toBe(true);
  });
  it("twenty-five days later every flying satellite is cancelled, with the reason (R3)", () => {
    const later = new Date(issued.getTime() + 25 * 86_400_000);
    const rows = departures(sats, frascati, later, elements.error_model);
    const cancelled = rows.filter((r) => r.status === "CANCELLED");
    expect(cancelled.length).toBeGreaterThan(5);
    expect(cancelled[0].why).toMatch(/beyond the .*-day limit/);
    expect(rows.some((r) => r.status === "SCHEDULED")).toBe(false);
  });
  it("names the instrument and what it sees", () => {
    const byName = (n: string) => elements.satellites.find((s) => s.name === n)!;
    expect(instrumentLabel(byName("Sentinel-2C"))).toBe("MSI OPTICAL");
    expect(instrumentLabel(byName("Sentinel-1C"))).toBe("C-SAR RADAR");
    expect(instrumentLabel(byName("Sentinel-5P"))).toBe("TROPOMI ATMOS.");
    // From the fleet file, not guessed from swath width: VIIRS's 3,040 km strip is a camera, not a sounder.
    expect(instrumentLabel(byName("NOAA-20"))).toBe("VIIRS OPTICAL");
    expect(instrumentLabel(byName("Sentinel-6A Michael Freilich"))).toBe("POSEIDON-4 ALTIM.");
  });
});

describe("what the board says as the clock runs", () => {
  it("a pass becomes IMAGING NOW within the overhead window and goes back if the clock is moved away", async () => {
    const { withLiveStatus } = await import("./departures");
    const rows = departures(sats, frascati, issued, elements.error_model);
    const first = rows.find((r) => r.at)!;
    const atPass = withLiveStatus(rows, new Date(first.at!.getTime() + 30_000));
    expect(atPass.find((r) => r.key === first.key)?.status).toBe("IMAGING NOW");
    expect(atPass.find((r) => r.key === first.key)?.tone).toBe("go");
    const before = withLiveStatus(atPass, new Date(first.at!.getTime() - 3_600_000));
    expect(["SCHEDULED", "MAY MISS"]).toContain(before.find((r) => r.key === first.key)?.status);
  });
  it("every row carries a short remark for the board's remarks column", () => {
    const rows = departures(sats, frascati, issued, elements.error_model);
    for (const r of rows) {
      expect(r.remark.length).toBeGreaterThan(0);
      expect(r.remark.length).toBeLessThanOrEqual(34);
    }
    const later = departures(sats, frascati, new Date(issued.getTime() + 25 * 86_400_000), elements.error_model);
    expect(later.find((r) => r.status === "CANCELLED")?.remark).toMatch(/limit/);
  });
  it("knows the next moment a satellite's orbit data crosses its age limit", async () => {
    const { nextGateChange } = await import("./departures");
    const next = nextGateChange(sats, issued);
    const limits = sats.filter((t) => t.record.draws_footprint).map((t) => t.epoch.getTime() + t.record.age_limit_days * 86_400_000);
    expect(next).toBe(Math.min(...limits.filter((ms) => ms > issued.getTime())));
    expect(nextGateChange(sats, new Date(issued.getTime() + 400 * 86_400_000))).toBe(Number.POSITIVE_INFINITY);
  });
});

describe("a pass row as shown", () => {
  it("has a sentence-case word for every status code, while the codes stay the same", () => {
    const codes: Status[] = ["IMAGING NOW", "SCHEDULED", "MAY MISS", "CANCELLED", "NO PASS 72H", "RETIRED", "TESTING"];
    expect(Object.keys(STATUS_TEXT).sort()).toEqual([...codes].sort());
    expect(STATUS_TEXT["NO PASS 72H"]).toBe("No pass in 72 h");
    for (const code of codes) expect(STATUS_TEXT[code]).toMatch(/^[A-Z][a-z0-9 ]+$/);
    expect(departures(sats, frascati, new Date(), elements.error_model).every((d) => d.status in STATUS_TEXT)).toBe(true);
  });

  it("names the instrument and what it measures in sentence case, keeping the instrument's own capitals", () => {
    const record = (name: string) => elements.satellites.find((s) => s.name.startsWith(name))!;
    expect(instrumentLabel(record("Sentinel-2C"))).toBe("MSI OPTICAL");
    expect(instrumentText(record("Sentinel-2C"))).toBe("MSI, optical");
    expect(instrumentText(record("Sentinel-1C"))).toMatch(/^C-SAR, radar$/);
  });
});
