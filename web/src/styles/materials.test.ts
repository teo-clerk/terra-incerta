// Text must stay readable over anything the globe can put behind a panel. The worst case for a dark see-through panel
// is white (snow, cloud, salt): each material's tint is laid over white, and over black, and every text colour that
// sits on it is measured there. Blur and saturation leave a white backdrop white; the filter's brightness dims it, and
// is read from the stylesheet, so the tint can be no lighter than that dimming allows. Faces are lit from one corner:
// the lit corner, the brightest thing under the text, is what is measured.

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
/** White cloud as the panels' filter leaves it. A browser that cannot run the filter gets the solid surface instead. */
const CLOUD: Rgb = (() => {
  const dim = Number(/brightness\(([\d.]+)\)/.exec(tokens.get("--blur") ?? "")?.[1] ?? 1);
  return [255 * dim, 255 * dim, 255 * dim];
})();
const lay = (name: string, behind: Rgb): Rgb => { const c = colour(name); return over(c.rgb, c.alpha, behind); };
/** A floating panel at its lit corner. */
const chassis = (material: string, behind: Rgb): Rgb => lay("--sheen", lay(material, behind));
const ratio = (text: string, behind: Rgb) => contrastRatio(lay(text, behind), behind);

/** Every surface text sits on, each over the worst backdrop it can have. */
const SURFACES: Record<string, Rgb> = {
  "glass over white": chassis("--glass", CLOUD),
  "glass over black": chassis("--glass", BLACK),
  "thick over white": chassis("--glass-thick", CLOUD),
  "thick over black": chassis("--glass-thick", BLACK),
  "a row on thick over white": lay("--surface-2", chassis("--glass-thick", CLOUD)),
  "a hovered or switched-on row on thick over white": lay("--surface-2-hi", chassis("--glass-thick", CLOUD)),
  "a well in glass over white": lay("--well", chassis("--glass", CLOUD)),
  "a well in a switched-on row on thick over white": lay("--well", lay("--surface-2-hi", chassis("--glass-thick", CLOUD))),
  "solid surface": chassis("--surface", BLACK),
  "a row on the solid surface": lay("--surface-2-hi", chassis("--surface", BLACK)),
  "a reading page": lay("--ground", BLACK),
  "a card on a reading page": lay("--surface-2", lay("--ground", BLACK)),
  "the page": lay("--backdrop", BLACK),
};

describe("the materials keep text readable over the brightest picture", () => {
  it.each(["--label", "--label-2", "--accent-text", "--good", "--warn"])("%s is at least 4.5:1 on every surface", (text) => {
    for (const [surface, behind] of Object.entries(SURFACES)) {
      expect(ratio(text, behind), `${text} on ${surface}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  // A control's lit face lightens the material under it, so what stands on one carries the primary label only.
  it("a control's own label is readable on its fill, on glass and thick, over white", () => {
    for (const fill of ["--fill", "--fill-hi"]) {
      for (const material of ["--glass", "--glass-thick"]) {
        expect(ratio("--label", lay(fill, chassis(material, CLOUD))), `--label on ${fill} on ${material}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(ratio("--accent-text", lay("--fill-hi", chassis("--glass", CLOUD))), "the open tab's icon, a mark").toBeGreaterThanOrEqual(3);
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

  it("a slider's knob, its filled groove and the ring round a chosen row are seen on every surface", () => {
    const knob = /--knob:\s*linear-gradient\([^,]+,\s*(#\w+),\s*(#\w+)\)/.exec(css);
    const darkest = parseColour(knob?.[2] ?? "")!.rgb;
    for (const [surface, behind] of Object.entries(SURFACES)) {
      expect(contrastRatio(darkest, behind), `the knob on ${surface}`).toBeGreaterThanOrEqual(3);
      expect(ratio("--accent-text", behind), `the ring on ${surface}`).toBeGreaterThanOrEqual(3);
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
