import { describe, expect, it } from "vitest";
import { SEVERITY } from "../sentinel2/severity";
import { pairLine, severityLine } from "./pictureWords";

const found = (iso: string, clear: number, satellite = "Sentinel-2C") => ({ scene: { satellite, taken: new Date(iso) }, clear });
const READY = { kind: "ready" as const, before: found("2026-11-09T10:20:00Z", 0.954), after: found("2026-11-17T10:20:00Z", 1) };

describe("the 10 m chapters' words", () => {
  it("name the two pictures, how clear, and where the divider puts them", () => {
    expect(pairLine(READY, false)).toBe("Before: Sentinel-2C on 9 Nov 2026, 95 % clear. After: Sentinel-2C on 17 Nov 2026, 100 % clear. "
      + "The picture before is left of the white divider on the globe, after to its right; drag it to compare.");
  });

  it("say when the clock cannot reach the picture after, which then stays hidden", () => {
    expect(pairLine(READY, true)).toContain("The clock cannot reach the moment the picture after was taken, so it is hidden.");
  });

  it("say what the search is doing, what it found none of, and a failure", () => {
    expect(pairLine({ kind: "searching" }, false)).toBe("Searching Sentinel-2 for a clear picture since the first report, and one from before it…");
    expect(pairLine({ kind: "none", missing: "before", screened: 2, listed: { before: 3, after: 2 } }, false)).toContain("(3 listed)");
    expect(pairLine({ kind: "error", message: "the catalogue answered 503" }, false)).toBe("The Sentinel-2 archive could not be read: the catalogue answered 503. This chapter shows nothing rather than a guess.");
    expect(pairLine({ kind: "idle" }, false)).toBe("");
  });

  it("count the burned area by class, burned classes only, worst first, with each class's colour", () => {
    const byClass = SEVERITY.map(() => 0);
    byClass[6] = 700; byClass[3] = 300; byClass[2] = 9000;
    const line = severityLine({ kind: "done", regionKm2: 400, area: { counts: { samples: 10_000, byClass, noEvidence: 0, notMeasured: 0 } } });
    expect(line.text).toBe("Burned, at any severity: 40 km² of the 400 km² box. High 28 km², low 12 km².");
    expect(line.rows.map((r) => r.label)).toEqual(["High", "Low"]);
    expect(line.rows[0].rgb).toEqual(SEVERITY[6].rgb);
  });

  it("say when nothing in the box burned, while it counts, and a failed count", () => {
    const byClass = SEVERITY.map(() => 0);
    byClass[2] = 10_000;
    expect(severityLine({ kind: "done", regionKm2: 400, area: { counts: { samples: 10_000, byClass, noEvidence: 0, notMeasured: 0 } } }).text)
      .toBe("Burned, at any severity: 0.0 km² of the 400 km² box. No burn severity class is drawn here.");
    expect(severityLine({ kind: "measuring" }).text).toBe("Counting the burned area over the whole box…");
    expect(severityLine({ kind: "error", message: "out of budget" }).text).toBe("The burned area could not be counted: out of budget.");
  });
});
