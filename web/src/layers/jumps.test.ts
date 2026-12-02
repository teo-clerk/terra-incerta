// The Layers drawer's jump bar (docs/plans/2026-11-layer-picker.md, stage 2): six chips, each landing on a row or a
// section that is really in the drawer, and each landing just under the bar.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Layer } from "../lib/types";
import { listed } from "./choice";
import { JUMPS, MAX_BAR_SHARE, READER_INPUT, SECTION_IDS, afterGlide, barSticks, jumpTop, jumpsFor } from "./jumps";

// Read from beside this file, so the test does not depend on the folder it is run from.
const registry = JSON.parse(readFileSync(new URL("../../public/data/layers.json", import.meta.url), "utf8")) as { layers: Layer[] };
const listedIds = listed(registry.layers).map((l) => l.id);

describe("the jump bar's chips", () => {
  it("has six chips with six different labels", () => {
    expect(JUMPS).toHaveLength(6);
    expect(new Set(JUMPS.map((j) => j.label)).size).toBe(6);
  });

  it("lands each row chip on a row the registry lists, not on a part drawn under another row's switch", () => {
    const rows = JUMPS.filter((j) => j.kind === "row");
    expect(rows.length).toBeGreaterThan(0);
    for (const jump of rows) expect(listedIds).toContain(jump.id);
  });

  it("lands each section chip on one of the drawer's nine sections", () => {
    expect(SECTION_IDS).toHaveLength(9);
    const sections = JUMPS.filter((j) => j.kind === "section");
    expect(sections.length).toBeGreaterThan(0);
    for (const jump of sections) expect(SECTION_IDS).toContain(jump.id);
  });

  it("keeps every chip while the registry lists all their rows", () => {
    expect(jumpsFor(listedIds)).toEqual(JUMPS);
  });

  it("leaves out a chip whose row is not listed, and keeps the section chips", () => {
    const withoutFires = listedIds.filter((id) => id !== "viirs_fires");
    const kept = jumpsFor(withoutFires);
    expect(kept.map((j) => j.label)).not.toContain("Fire");
    expect(kept).toHaveLength(JUMPS.length - 1);
    expect(kept.filter((j) => j.kind === "section")).toEqual(JUMPS.filter((j) => j.kind === "section"));
  });

  it("does not change the table it reads from", () => {
    const before = JSON.stringify(JUMPS);
    jumpsFor([]);
    expect(JSON.stringify(JUMPS)).toBe(before);
  });
});

describe("where a chip lands", () => {
  const base = { containerTop: 100, scrollTop: 400, barHeight: 36, scrollMax: 4000 };

  it("puts the target's top just under the bar", () => {
    // The target is 300 px below the drawer's top edge on screen, the drawer already scrolled 400 px.
    expect(jumpTop({ ...base, targetTop: 400 })).toBe(400 + 300 - 36);
  });

  it("scrolls back up for a target above the visible part", () => {
    expect(jumpTop({ ...base, targetTop: 0 })).toBe(400 - 100 - 36);
  });

  it("never scrolls above the list's start", () => {
    expect(jumpTop({ ...base, scrollTop: 0, targetTop: 120 })).toBe(0);
  });

  it("never scrolls past the list's end", () => {
    expect(jumpTop({ ...base, targetTop: 9000 })).toBe(4000);
  });

  it("gives a whole number of pixels", () => {
    expect(Number.isInteger(jumpTop({ ...base, targetTop: 400.6, barHeight: 35.2 }))).toBe(true);
  });
});

describe("whether the bar sticks", () => {
  it("sticks while it takes at most a quarter of the drawer's visible height", () => {
    expect(MAX_BAR_SHARE).toBe(0.25);
    expect(barSticks(38, 424)).toBe(true); // a laptop, 9 %
    expect(barSticks(38, 174)).toBe(true); // a phone on its side, 22 %
    expect(barSticks(25, 100)).toBe(true); // exactly a quarter
  });

  it("lets go once it would take more, as at 400 % zoom", () => {
    expect(barSticks(26, 100)).toBe(false);
    expect(barSticks(68, 143)).toBe(false); // 320 x 256: two lines, 48 %
  });

  it("keeps sticking while the drawer has no height to measure yet", () => {
    expect(barSticks(38, 0)).toBe(true);
  });
});

describe("after a glide", () => {
  const watched = () => {
    const list = new EventTarget();
    const aims: number[] = [];
    const watch = afterGlide(list, () => aims.push(aims.length + 1));
    return { list, aims, watch };
  };

  it("aims at the place again once the glide has ended", () => {
    const { list, aims } = watched();
    list.dispatchEvent(new Event("scrollend"));
    expect(aims).toEqual([1]);
  });

  it("aims again only once, though the list scrolls and ends again afterwards", () => {
    const { list, aims } = watched();
    list.dispatchEvent(new Event("scrollend"));
    list.dispatchEvent(new Event("scrollend"));
    expect(aims).toEqual([1]);
  });

  it.each(READER_INPUT)("leaves a glide the reader took over with a %s where they left it", (type) => {
    const { list, aims } = watched();
    list.dispatchEvent(new Event(type));
    list.dispatchEvent(new Event("scrollend"));
    expect(aims).toEqual([]);
  });

  it("does nothing once called off, by a second press or by the bar going away", () => {
    const { list, aims, watch } = watched();
    watch.abort();
    list.dispatchEvent(new Event("scrollend"));
    expect(aims).toEqual([]);
  });

  it("does not take a scroll for the reader's own input", () => {
    const { list, aims } = watched();
    list.dispatchEvent(new Event("scroll"));
    list.dispatchEvent(new Event("scrollend"));
    expect(aims).toEqual([1]);
  });
});
