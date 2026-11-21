import { describe, expect, it } from "vitest";
import { pairWindows } from "./pair";

const DAY = 86_400_000;

describe("the two windows a fire's pictures are looked for in", () => {
  const first = new Date("2026-11-05T00:00:00Z"), now = new Date("2026-11-14T12:00:00Z");

  it("looks after from the first report to now", () => {
    const { after } = pairWindows(first, now);
    expect(after).toEqual({ from: first, to: now });
  });

  it("looks before from 60 days to 2 days ahead of the first report, since fires are often reported a day or two late", () => {
    const { before } = pairWindows(first, now);
    expect(before.to.getTime()).toBe(first.getTime() - 2 * DAY);
    expect(before.from.getTime()).toBe(first.getTime() - 60 * DAY);
  });

  it("leaves no time after a first report the clock has not reached", () => {
    const { after, before } = pairWindows(new Date(now.getTime() + DAY), now);
    expect(after.from).toEqual(now);
    expect(before.to.getTime()).toBe(now.getTime() - 2 * DAY);
  });
});
