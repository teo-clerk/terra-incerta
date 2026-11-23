import { describe, expect, it } from "vitest";
import { MAX_SCAN_SKEW_MS, scanOfItsFile } from "./scanTime";

describe("a scan of its file's own time", () => {
  const trueAt = new Date("2026-11-23T01:29:58Z");
  it("is the scan's time when they agree, as the job writes them", () => {
    expect(scanOfItsFile("2026-11-23T01:29:58Z", trueAt)).toBe(trueAt.getTime());
    expect(scanOfItsFile("2026-11-23T02:29:58Z", trueAt)).toBe(trueAt.getTime() + MAX_SCAN_SKEW_MS);
  });
  it("is refused over an hour apart, or when it is not a time", () => {
    expect(scanOfItsFile("2026-11-23T02:29:59Z", trueAt)).toBeNull();
    expect(scanOfItsFile("2026-11-22T20:00:00Z", trueAt)).toBeNull();
    expect(scanOfItsFile("soon", trueAt)).toBeNull();
  });
});
