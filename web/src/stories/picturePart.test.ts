import { describe, expect, it } from "vitest";
import { SEVERITY } from "../sentinel2/severity";
import { picturePart, type PictureView } from "./picturePart";

const BOX = "41.80–42.00° N, 12.35–12.65° E";
const found = (iso: string) => ({ scene: { satellite: "Sentinel-2C", taken: new Date(iso) }, clear: 1 });
const READY = { kind: "ready" as const, before: found("2026-11-09T10:20:00Z"), after: found("2026-11-17T10:20:00Z") };
const view = (over: Partial<PictureView> = {}): PictureView => ({
  state: READY, burn: { kind: "idle" }, hidden: { after: false }, mode: "infrared", modes: ["true", "infrared", "severity"], ...over,
});
const at = (picture: "pair" | "severity" | undefined, gate: "consent" | "searching" | "measuring" | null, v: PictureView, ended = false) =>
  picturePart({ picture }, { ended, gate, view: v, box: BOX });

describe("a 10 m chapter's part of the story's panel", () => {
  it("is nothing for a chapter without pictures, or a question left at the story's end", () => {
    expect(at(undefined, null, view())).toBeNull();
    expect(at("pair", "consent", view({ state: { kind: "idle" } }), true)).toBeNull();
  });

  it("asks first in the card's words, saying the yes lasts the visit", () => {
    const p = at("pair", "consent", view({ state: { kind: "idle" } }))!;
    expect(p.ask).toContain(`around its last report (${BOX}) and the two date ranges`);
    expect(p.ask).toContain("Your yes lasts this visit");
    expect(p.sent).toBeNull();
  });

  it("once agreed, says what this chapter sends, whether the yes was given here or earlier on a card", () => {
    const p = at("pair", "searching", view({ state: { kind: "searching" } }))!;
    expect(p.ask).toBeNull();
    expect(p.sent).toBe(`This chapter sends Element 84 Earth Search a box about 20 km across around the fire's last report (${BOX}), as each place and fire you open this visit does; the parts of the pictures you look at are read from Amazon's servers.`);
    expect(p.line).toMatch(/^Searching Sentinel-2/);
    // Agreed earlier, the chapter's first render (its search not started yet) already says it is searching.
    expect(at("pair", "searching", view({ state: { kind: "idle" } }))!.line).toMatch(/^Searching Sentinel-2/);
  });

  it("names the pictures, and the view drawn when the infrared bands are missing", () => {
    expect(at("pair", null, view())!.line).toMatch(/^Before: Sentinel-2C on 9 Nov 2026, 100 % clear\./);
    expect(at("pair", null, view({ mode: "true", modes: ["true"] }))!.line)
      .toContain("These pictures lack the bands for infrared, so they are shown in true colour.");
    // Just back from the severity chapter the view is still severity for a render; the pictures have infrared.
    expect(at("pair", null, view({ mode: "severity" }))!.line).not.toContain("lack the bands");
  });

  it("offers to search again after a failure, and to count again after a failed count", () => {
    expect(at("pair", null, view({ state: { kind: "error", message: "the catalogue answered 503" } }))!.retry).toBe("search");
    expect(at("severity", null, view({ burn: { kind: "error", message: "out of budget" } }))!.retry).toBe("count");
    expect(at("pair", null, view())!.retry).toBeNull();
  });

  it("counts, then gives the burned area by class, and says when the bands or the clock stop severity being drawn", () => {
    expect(at("severity", "measuring", view())!.line).toBe("Counting the burned area over the whole box…");
    const byClass = SEVERITY.map(() => 0);
    byClass[6] = 1000; byClass[2] = 9000;
    const done = view({ burn: { kind: "done", regionKm2: 400, area: { counts: { samples: 10_000, byClass, noEvidence: 0, notMeasured: 0 } } } });
    expect(at("severity", null, done)!.line).toBe("Burned, at any severity: 40 km² of the 400 km² box. High 40 km².");
    expect(at("severity", null, done)!.rows.map((r) => r.label)).toEqual(["High"]);
    expect(at("severity", null, { ...done, hidden: { after: true } })!.line)
      .toContain("The clock cannot reach the moment the picture after was taken, so burn severity is not drawn; the count is from the pictures themselves.");
    expect(at("severity", null, { ...done, hidden: { after: true } })!.rows).toEqual([]);
    expect(at("severity", null, view({ mode: "infrared", modes: ["true", "infrared"] }))!.line)
      .toBe("These pictures lack the bands burn severity needs (shortwave and narrow near-infrared light), so it is neither drawn nor counted.");
  });

  it("before the pair is found, the severity chapter says what the search says", () => {
    expect(at("severity", "searching", view({ state: { kind: "searching" } }))!.line).toMatch(/^Searching Sentinel-2/);
  });
});
