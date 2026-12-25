import { describe, expect, it } from "vitest";
import { atRest, clip, EASY_CARD_H, GAP, grow, MIN_CARD_H, partThatFits, placeCard, type Box } from "./tutorialPlace";

const box = (left: number, top: number, width: number, height: number): Box => ({ left, top, width, height });
const end = (p: { top: number; maxHeight: number }, natural: number) => p.top + Math.min(natural, p.maxHeight);

describe("the ring", () => {
  it("is cut to the part of its target that shows, and is gone with it", () => {
    const drawer = box(10, 300, 370, 300);
    expect(clip(box(20, 250, 350, 100), drawer)).toEqual(box(20, 300, 350, 50));
    expect(clip(box(20, 320, 350, 100), drawer)).toEqual(box(20, 320, 350, 100));
    expect(clip(box(20, 100, 350, 200), drawer)).toBeNull();
  });
  it("goes to where a panel still sliding or growing in will put its target", () => {
    const rest = box(0, 292, 390, 372);
    expect(atRest(box(16, 357, 358, 130), box(0, 316, 390, 372), rest)).toEqual(box(16, 333, 358, 130));
    const grown = atRest(box(18, 208, 96, 48), box(8, 200, 192, 400), box(4, 200, 200, 416.6666667));
    expect(grown.top).toBeCloseTo(208.33, 1);
    expect(grown.width).toBeCloseTo(100, 1);
    expect(atRest(box(1, 2, 3, 4), rest, rest)).toEqual(box(1, 2, 3, 4));
  });
  it("stands a little outside a control, and inside the globe", () => {
    expect(grow(box(10, 10, 100, 40), 3)).toEqual(box(7, 7, 106, 46));
    expect(grow(box(0, 52, 1000, 800), -6)).toEqual(box(6, 58, 988, 788));
  });
});

describe("the card in a wide window", () => {
  const column = box(16, 68, 380, 96), area = box(16, 60, 1408, 824);
  it("stands beside the column, level with what it points at", () => {
    const p = placeCard({ target: box(20, 124, 90, 36), column, area, natural: 220, narrow: false });
    expect(p).toMatchObject({ left: 396 + GAP, top: 124, scrolls: false });
  });
  it("moves up rather than run off the bottom, beside a row low in the drawer", () => {
    const p = placeCard({ target: box(20, 800, 350, 90), column: box(16, 68, 380, 780), area, natural: 220, narrow: false });
    expect(end(p, 220)).toBe(884);
  });
  it("stands at the foot of the left column for the globe itself", () => {
    const p = placeCard({ target: null, column, area: box(16, 60, 1408, 740), natural: 220, narrow: false });
    expect(p).toMatchObject({ left: 16, top: 580 });
  });
});

describe("the card on a phone", () => {
  const column = box(10, 58, 370, 94), area = box(10, 56, 370, 600);
  it("stands at the foot, wherever the step points", () => {
    for (const target of [null, box(14, 112, 80, 36)]) {
      const p = placeCard({ target, column, area, natural: 220, narrow: true });
      expect(end(p, 220)).toBe(656);
      expect(p.scrolls).toBe(false);
    }
  });
  it("gives up height, and scrolls its words, before it covers what it points at or the tabs", () => {
    const row = box(20, 340, 350, 120);
    const p = placeCard({ target: row, column, area, natural: 260, narrow: true });
    expect(p.top).toBe(460 + GAP);
    expect(p.scrolls).toBe(true);
    const short = placeCard({ target: null, column, area: box(10, 56, 300, 250), natural: 260, narrow: true });
    expect(short.top).toBe(152 + GAP);
  });
  it("points at a row's title line where the whole row would leave it no easy room", () => {
    const row = box(20, 215, 280, 196), title = box(32, 224, 256, 75);
    expect(partThatFits([row, title], area)).toBe(0);
    const short = box(10, 56, 300, 416);
    expect(partThatFits([row, title], short)).toBe(1);
    expect(placeCard({ target: title, column, area: short, natural: 260, narrow: true }).maxHeight).toBeGreaterThanOrEqual(EASY_CARD_H);
    expect(partThatFits([row, title], box(10, 56, 300, 192))).toBe(1);
  });
  it("keeps room for its buttons in a window too short for both", () => {
    const p = placeCard({ target: box(10, 150, 300, 90), column, area: box(10, 56, 300, 192), natural: 260, narrow: true });
    expect(p).toMatchObject({ maxHeight: MIN_CARD_H, top: 248 - MIN_CARD_H, scrolls: true });
  });
});
