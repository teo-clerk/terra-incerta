// Text must stay readable over anything the globe can put behind a panel. The worst case for a dark see-through panel
// is white (snow, cloud, salt): each material's tint is laid over white, and over black, and every text colour that
// sits on it is measured there. Blur and saturation leave a white backdrop white, so the tint alone decides.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio, over, parseColour, type Rgb } from "./contrast";

const css = readFileSync(join("src", "styles", "tokens.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rootBlock = css.slice(css.indexOf(":root {")).split("}")[0];
const tokens = new Map([...rootBlock.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));

function colour(name: string) {
  const value = tokens.get(name);
  const parsed = value === undefined ? null : parseColour(value);
  if (!parsed) throw new Error(`${name} is not a hex or rgb colour in :root: ${value}`);
  return parsed;
}

const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];
const lay = (name: string, behind: Rgb): Rgb => { const c = colour(name); return over(c.rgb, c.alpha, behind); };
const ratio = (text: string, behind: Rgb) => contrastRatio(lay(text, behind), behind);

/** Every surface text sits on, each over the worst backdrop it can have. */
const SURFACES: Record<string, Rgb> = {
  "glass over white": lay("--glass", WHITE),
  "glass over black": lay("--glass", BLACK),
  "thick over white": lay("--glass-thick", WHITE),
  "thick over black": lay("--glass-thick", BLACK),
  "a row on thick over white": lay("--surface-2", lay("--glass-thick", WHITE)),
  "a hovered or switched-on row on thick over white": lay("--surface-2-hi", lay("--glass-thick", WHITE)),
  "solid surface": lay("--surface", BLACK),
  "a row on the solid surface": lay("--surface-2", lay("--surface", BLACK)),
  "the page": lay("--backdrop", BLACK),
};

describe("the materials keep text readable over the brightest picture", () => {
  it.each(["--label", "--label-2", "--accent-text", "--good", "--warn"])("%s is at least 4.5:1 on every surface", (text) => {
    for (const [surface, behind] of Object.entries(SURFACES)) {
      expect(ratio(text, behind), `${text} on ${surface}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  // A control's grey fill lightens the glass under it. The chosen page in the header, the open tab, a hovered zoom
  // button and a chip carry the primary label only; the quiet status word on a card is the one secondary label on a fill.
  it("a control's own label is readable on its fill, on glass and thick, over white", () => {
    for (const fill of ["--fill", "--fill-hi"]) {
      for (const material of ["--glass", "--glass-thick"]) {
        expect(ratio("--label", lay(fill, lay(material, WHITE))), `--label on ${fill} on ${material}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(ratio("--label-2", lay("--fill", lay("--glass-thick", WHITE))), "the quiet status word").toBeGreaterThanOrEqual(4.5);
  });

  it("the failure colour is for marks, and its text colour is readable on every surface, glass included", () => {
    for (const [surface, behind] of Object.entries(SURFACES)) expect(ratio("--bad-text", behind), surface).toBeGreaterThanOrEqual(4.5);
    expect(ratio("--bad", SURFACES["solid surface"])).toBeGreaterThanOrEqual(3);
  });

  it("the quietest label is kept to large text and marks: at least 3:1 everywhere", () => {
    for (const [surface, behind] of Object.entries(SURFACES)) {
      expect(ratio("--label-3", behind), `--label-3 on ${surface}`).toBeGreaterThanOrEqual(3);
    }
  });

  it("text on the accent and status fills is readable", () => {
    expect(contrastRatio(colour("--on-accent").rgb, colour("--accent").rgb)).toBeGreaterThanOrEqual(4.5);
    for (const fill of ["--good", "--warn", "--bad"]) {
      expect(contrastRatio(colour("--on-status").rgb, colour(fill).rgb), fill).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("the focus ring shows over black and, by its halo, over white", () => {
    expect(contrastRatio(colour("--focus").rgb, BLACK)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(lay("--focus-halo", WHITE), WHITE)).toBeGreaterThanOrEqual(3);
  });
});

describe("the materials fall back to solid", () => {
  const block = (query: string) => {
    const start = css.indexOf(query);
    expect(start, query).toBeGreaterThanOrEqual(0);
    return css.slice(start, css.indexOf("}", css.indexOf(":root", start)) + 1);
  };

  it.each([
    "@media (prefers-reduced-transparency: reduce)",
    "@media (prefers-contrast: more)",
    "@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))",
  ])("under %s", (query) => {
    const text = block(query);
    expect(text).toMatch(/--glass:\s*var\(--surface\);/);
    expect(text).toMatch(/--glass-thick:\s*var\(--surface\);/);
    expect(text).toMatch(/--blur:\s*none;/);
  });
});
