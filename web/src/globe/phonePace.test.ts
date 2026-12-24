import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAX_PIXEL_RATIO } from "./closeIn";
import { MOVING_PIXEL_RATIO, paceFor, PHONE_QUERY, RESTING_FPS, SETTLE_MS } from "./phonePace";

describe("a phone's pace", () => {
  it("rests at a calm rate and full sharpness", () => {
    expect(paceFor(SETTLE_MS, SETTLE_MS)).toEqual({ fps: RESTING_FPS, pixelRatio: MAX_PIXEL_RATIO });
  });
  it("draws every frame it can from the first touch, and coarser pixels only while the camera moves", () => {
    expect(paceFor(SETTLE_MS, 0)).toEqual({ fps: undefined, pixelRatio: MAX_PIXEL_RATIO });
    expect(paceFor(0, 60_000)).toEqual({ fps: undefined, pixelRatio: MOVING_PIXEL_RATIO });
  });
  it("is decided by the query the stylesheet drops the panels' live blur for", () => {
    const css = readFileSync("src/styles/tokens.css", "utf8");
    const block = css.slice(css.indexOf(`@media ${PHONE_QUERY} {`));
    expect(css).toContain(`@media ${PHONE_QUERY} {`);
    expect(block.slice(0, block.indexOf("}\n}"))).toContain("--blur: none;");
  });
});
