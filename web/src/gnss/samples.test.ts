// The committed samples (web/public/data/feeds), written by the job from a real scan, as the page reads them: a file
// the job writes that the page would refuse fails here, before it is ever published.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isAircraftRecords } from "../aircraft/file";
import { isFeedEnvelope } from "../feeds/envelope";
import { isGnssRecords } from "./file";

const sample = (name: string): unknown => JSON.parse(readFileSync(`public/data/feeds/${name}.json`, "utf8"));

describe("the job's files, read by the page", () => {
  it("the interference map's", () => {
    const file = sample("gnss");
    expect(isFeedEnvelope(file, "gnss")).toBe(true);
    expect(isGnssRecords((file as { records: unknown }).records)).toBe(true);
  });

  it("the aircraft's", () => {
    const file = sample("aircraft");
    expect(isFeedEnvelope(file, "aircraft")).toBe(true);
    expect(isAircraftRecords((file as { records: unknown }).records)).toBe(true);
  });
});
