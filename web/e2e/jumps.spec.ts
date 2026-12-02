import { expect, test, type Page } from "@playwright/test";
import { SECTION_IDS } from "../src/layers/jumps";
import { openGlobe, seriousProblems } from "./globe-helpers";

// The Layers drawer's shorter list (docs/plans/2026-11-layer-picker.md, stage 2): a bar of six chips at the drawer's
// top, each landing on a place in the list just under the bar; the two long section notes one line each, the rest one
// tap deeper; and the privacy lines of the rows that ask another host shortened, their full sentences one tap deeper.
// The minimums are the whole rows each place showed at the drawer's top before the bar (scratchpad landings.cjs,
// measured 2026-11-28 on the stage 1 build).

const LAPTOP = { width: 1232, height: 640 };
const CHIPS = ["Fire", "Clouds", "Photos", "Map", "Wind", "Aircraft"] as const;
type Chip = (typeof CHIPS)[number];
/** Each chip's target: a row's switch or a section's heading. */
const TARGET: Record<Chip, string> = {
  Fire: "layer-viirs_fires", Clouds: "layer-goes_east_infrared", Photos: "layers-base",
  Map: "layer-natural_earth_names", Wind: "layers-wind", Aircraft: "layers-air",
};
const ROWS_AT_LANDING: Record<Chip, number> = { Fire: 3, Clouds: 2, Photos: 1, Map: 2, Wind: 2, Aircraft: 2 };
/** Whole rows on opening, before the bar: 2 at 1232 x 640, 4 at 1440 x 900, 3 at 390 x 844. */
const ROWS_ON_OPENING = [
  { size: LAPTOP, rows: 2 },
  { size: { width: 1440, height: 900 }, rows: 4 },
  { size: { width: 390, height: 844 }, rows: 3 },
];
const ASKED_HOSTS = ["view.eumetsat.int", "meri.digitraffic.fi", "weathercam.digitraffic.fi"];

async function openLayers(page: Page) {
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  await expect(page.locator("#drawer").getByLabel("Wind at 10 m", { exact: true })).toBeVisible({ timeout: 20_000 });
  // Measure only once the drawer's entrance has finished, or every length reads a little short.
  await expect.poll(() => page.evaluate(() => document.querySelector(".drawer")?.getAnimations().every((a) => a.playState === "finished"))).toBe(true);
}

const bar = (page: Page) => page.locator("#drawer").getByRole("navigation", { name: "Jump to" });

/** Where the target of a chip sits against the bar's bottom, and how many whole rows show below the bar. */
function landing(page: Page, targetId: string) {
  return page.evaluate((id) => {
    const drawer = document.querySelector<HTMLElement>(".drawer")!;
    const jumps = drawer.querySelector(".layer-jumps")!;
    const target = document.getElementById(id)!;
    const shown = target.closest(".layer-card") ?? target.closest("section") ?? target;
    const under = jumps.getBoundingClientRect().bottom;
    const box = drawer.getBoundingClientRect();
    const whole = [...drawer.querySelectorAll(".layer-card")]
      .filter((c) => { const r = c.getBoundingClientRect(); return r.top >= under - 0.5 && r.bottom <= box.bottom + 0.5; }).length;
    return {
      offset: shown.getBoundingClientRect().top - under,
      atEnd: drawer.scrollTop >= drawer.scrollHeight - drawer.clientHeight - 1,
      inList: shown.getBoundingClientRect().top - box.top + drawer.scrollTop,
      focused: document.activeElement === target,
      whole,
    };
  }, targetId);
}

/** Whole rows below the bar with the list at its start. */
function rowsOnOpening(page: Page) {
  return page.evaluate(() => {
    const drawer = document.querySelector<HTMLElement>(".drawer")!;
    drawer.scrollTop = 0;
    const under = drawer.querySelector(".layer-jumps")!.getBoundingClientRect().bottom;
    const bottom = drawer.getBoundingClientRect().bottom;
    return [...drawer.querySelectorAll(".layer-card")]
      .filter((c) => { const r = c.getBoundingClientRect(); return r.top >= under - 0.5 && r.bottom <= bottom + 0.5; }).length;
  });
}

/** The focused element's top against the bar's bottom. */
const focusedBelowBar = (page: Page) => page.evaluate(() => {
  const under = document.querySelector(".layer-jumps")!.getBoundingClientRect().bottom;
  return (document.activeElement?.getBoundingClientRect().top ?? -Infinity) - under;
});

test("the bar is one line of six chips at the drawer's top, and stays there while the list scrolls", async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await openGlobe(page);
  await openLayers(page);
  const chips = bar(page).getByRole("button");
  await expect(chips).toHaveText([...CHIPS]);
  const tops = await chips.evaluateAll((buttons) => buttons.map((b) => Math.round(b.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(1);

  const at = (scroll: number) => page.evaluate((top) => {
    const drawer = document.querySelector<HTMLElement>(".drawer")!;
    drawer.scrollTop = top;
    const box = drawer.getBoundingClientRect();
    const own = drawer.querySelector(".layer-jumps")!.getBoundingClientRect();
    return { top: own.top - (box.top + drawer.clientTop), left: own.left - (box.left + drawer.clientLeft), width: own.width,
      inside: drawer.clientWidth, height: own.height };
  }, scroll);
  for (const scroll of [0, 1200, 99_999]) {
    const seen = await at(scroll);
    expect(Math.abs(seen.top)).toBeLessThanOrEqual(1);
    // It spans the drawer's whole width, so rows passing under it are covered from edge to edge.
    expect(Math.abs(seen.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(seen.width - seen.inside)).toBeLessThanOrEqual(1);
    expect(seen.height).toBeLessThanOrEqual(40);
  }
  expect(seriousProblems()).toEqual([]);
});

test("each chip lands its place just under the bar, in the list's order, with the focus on it and its rows in view", async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await openGlobe(page);
  await openLayers(page);
  let previous = -Infinity;
  for (const chip of CHIPS) {
    // From the list's far end, so each press scrolls back up.
    await page.evaluate(() => { const d = document.querySelector<HTMLElement>(".drawer")!; d.scrollTop = d.scrollHeight; });
    await bar(page).getByRole("button", { name: chip, exact: true }).click();
    const seen = await landing(page, TARGET[chip]);
    if (seen.atEnd) expect(seen.offset, chip).toBeGreaterThanOrEqual(-1);
    else expect(Math.abs(seen.offset), chip).toBeLessThanOrEqual(1);
    expect(seen.focused, chip).toBe(true);
    expect(seen.whole, chip).toBeGreaterThanOrEqual(ROWS_AT_LANDING[chip]);
    expect(seen.inList, chip).toBeGreaterThan(previous);
    previous = seen.inList;
  }
});

test("after a landing, Shift+Tab and Tab never leave the focus hidden under the bar", async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await openGlobe(page);
  await openLayers(page);
  await bar(page).getByRole("button", { name: "Wind", exact: true }).click();
  await expect(page.locator("#layers-wind")).toBeFocused();
  // Back into the row above, which sits under the bar or above the drawer.
  await page.keyboard.press("Shift+Tab");
  expect(await focusedBelowBar(page)).toBeGreaterThanOrEqual(-1);
  await page.keyboard.press("Tab");
  await expect(page.locator("#layer-wind")).toBeFocused();
  expect(await focusedBelowBar(page)).toBeGreaterThanOrEqual(-1);
});

interface Scrolling {
  /** How many times the drawer's scrolling has ended. */
  ended: number;
  /** How many times the page told the drawer where to scroll: the glide, then any aim again. */
  aimed: number;
  /** How many scrolls had ended when the reader's first wheel came, or null before it. */
  wheelAfterEnds: number | null;
}

/** Counts the drawer's ended scrolls and the page's scrollTo calls on it, and notes when the reader's first wheel came. */
function watchScrolling(page: Page) {
  return page.evaluate(() => {
    const drawer = document.querySelector<HTMLElement>(".drawer")!;
    const seen = { ended: 0, aimed: 0, wheelAfterEnds: null as number | null };
    (window as unknown as { __scrolling: typeof seen }).__scrolling = seen;
    const scrollTo = drawer.scrollTo.bind(drawer) as (options?: ScrollToOptions) => void;
    drawer.scrollTo = ((options?: ScrollToOptions) => { seen.aimed += 1; scrollTo(options); }) as typeof drawer.scrollTo;
    drawer.addEventListener("scrollend", () => { seen.ended += 1; });
    drawer.addEventListener("wheel", () => { seen.wheelAfterEnds ??= seen.ended; }, { capture: true, passive: true });
  });
}
const scrolling = (page: Page) => page.evaluate(() => (window as unknown as { __scrolling: Scrolling }).__scrolling);

test("a chip lands its place with motion too, though a row above it changes height during the glide", async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await openGlobe(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openLayers(page);
  await watchScrolling(page);
  // As a frame's age ticking onto another line does, twice: halfway there the first row, far above Wind, loses 30 px;
  // near the end the row just above Wind loses 16.
  await page.evaluate(() => {
    const drawer = document.querySelector<HTMLElement>(".drawer")!;
    const cards = [...drawer.querySelectorAll<HTMLElement>(".layer-card")];
    const wind = document.getElementById("layers-wind")!.closest("section")!;
    const aboveWind = cards.filter((c) => c.compareDocumentPosition(wind) & Node.DOCUMENT_POSITION_FOLLOWING).at(-1)!;
    const shrinkAt = (card: HTMLElement, from: number, by: number) => {
      const shrink = () => {
        if (drawer.scrollTop < from) return;
        drawer.removeEventListener("scroll", shrink);
        card.style.maxHeight = `${card.getBoundingClientRect().height - by}px`;
        card.style.overflow = "hidden";
      };
      drawer.addEventListener("scroll", shrink);
    };
    shrinkAt(cards[0], 1600, 30);
    shrinkAt(aboveWind, 2900, 16);
  });
  await bar(page).getByRole("button", { name: "Wind", exact: true }).click();
  await expect.poll(async () => (await scrolling(page)).ended, { timeout: 10_000 }).toBeGreaterThan(0);
  await expect.poll(async () => Math.abs((await landing(page, TARGET.Wind)).offset), { timeout: 3_000 }).toBeLessThanOrEqual(1);
  await expect(page.locator("#layers-wind")).toBeFocused();
  // The glide, then one aim again from where the place had moved to.
  expect((await scrolling(page)).aimed).toBe(2);
});

test("a glide the reader takes over with the wheel is not aimed again once it ends", async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await openGlobe(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openLayers(page);
  await watchScrolling(page);
  await bar(page).getByRole("button", { name: "Wind", exact: true }).click();
  // As the glide sets off, the reader scrolls on with the wheel. (Here the glide takes about a second and a half, seen
  // in three or four scroll events; a wheel then does not stop it, so where the list ends cannot tell a snap back from
  // the glide's own landing. What tells them apart is whether the page aims the list again.)
  await page.mouse.wheel(0, 300);
  await expect.poll(async () => (await scrolling(page)).ended, { timeout: 10_000 }).toBeGreaterThan(0);
  // Nothing marks an aim that does not come: give a late one the time a glide's end takes to arrive.
  await page.waitForTimeout(800);
  const { aimed, wheelAfterEnds } = await scrolling(page);
  // The wheel came before the glide had ended, so the reader really took it over.
  expect(wheelAfterEnds).toBe(0);
  // Only the glide itself: no aim again after the reader's own input.
  expect(aimed).toBe(1);
});

test("the two long section notes are one line each, their whole text one tap deeper and still read to their switches", async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await openGlobe(page);
  await openLayers(page);
  const drawer = page.locator("#drawer");
  const notes = [
    { heading: "layers-overlay", rest: "open the clock and drag its time back to see last week." },
    { heading: "layers-base", rest: "Photographs of the whole Earth, stitched from many passes." },
  ];
  for (const { heading, rest } of notes) {
    const more = drawer.locator("section", { has: page.locator(`#${heading}`) }).locator("details.note-more");
    const summary = more.locator("summary");
    await expect(summary).toContainText("one at a time");
    const lines = await summary.evaluate((e) => {
      const range = document.createRange();
      range.selectNodeContents(e);
      return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
    });
    expect(lines, heading).toBe(1);
    const body = drawer.locator(`#${heading}-note`);
    await expect(body).toBeHidden();
    await summary.click();
    await expect(body).toBeVisible();
    await expect(body).toContainText(rest);
  }
  // The one-at-a-time switches still hear their group's whole note, as before the notes were shortened: a description
  // is read from hidden text too.
  await expect(drawer.locator("#layer-viirs_fires")).toHaveAccessibleDescription(/drag its time back to see last week/);
  await expect(drawer.locator("#layer-viirs_true_colour")).toHaveAccessibleDescription(/stitched from many passes/);
});

test("the section headings the chips know are in the drawer, once each, in the drawer's order", async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await openGlobe(page);
  await openLayers(page);
  const seen = await page.evaluate((ids) =>
    [...document.querySelectorAll("#drawer [id]")].map((e) => e.id).filter((id) => ids.includes(id)), [...SECTION_IDS]);
  expect(seen).toEqual([...SECTION_IDS]);
});

test("in forced colours each chip keeps an outline and the bar its hairline, still one line on a 360 px phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.emulateMedia({ forcedColors: "active" });
  await openGlobe(page);
  await openLayers(page);
  const chips = bar(page).getByRole("button");
  const borders = await chips.evaluateAll((buttons) => buttons.map((b) => {
    const style = getComputedStyle(b);
    return `${style.borderTopWidth} ${style.borderTopStyle}`;
  }));
  expect(borders).toEqual(CHIPS.map(() => "1px solid"));
  const { hairline, canvas } = await page.evaluate(() => {
    const probe = document.createElement("div");
    probe.style.cssText = "forced-color-adjust: none; background: Canvas";
    document.body.append(probe);
    const canvasColour = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return { hairline: getComputedStyle(document.querySelector(".layer-jumps")!, "::after").backgroundColor, canvas: canvasColour };
  });
  expect(hairline).toMatch(/^rgb\(/);
  expect(hairline).not.toBe(canvas);
  const tops = await chips.evaluateAll((buttons) => buttons.map((b) => Math.round(b.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(1);
});

test("the room kept for the bar is its own height, though the drawer is drawn scaled when it is measured", async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await openGlobe(page);
  // As the drawer's entrance does for its first frames, held still so the measure cannot race it.
  await page.addStyleTag({ content: ".drawer { animation: none !important; transform: scale(0.9) !important; }" });
  await openLayers(page);
  const { room, height } = await page.evaluate(() => {
    const drawer = document.querySelector<HTMLElement>(".drawer")!;
    const nav = drawer.querySelector<HTMLElement>(".layer-jumps")!;
    return { room: getComputedStyle(drawer).getPropertyValue("--jumps-h").trim(), height: nav.offsetHeight };
  });
  expect(room).toBe(`${height}px`);
});

for (const contrast of ["no-preference", "more"] as const) {
  test.describe(`with contrast ${contrast}`, () => {
    test.use({ contrast });
    test("the bar draws the drawer's rim over itself, so the edge does not break where the bar sits", async ({ page }) => {
      await page.setViewportSize(LAPTOP);
      await openGlobe(page);
      await openLayers(page);
      const seen = await page.evaluate(() => {
        const drawer = document.querySelector<HTMLElement>(".drawer")!;
        const nav = drawer.querySelector<HTMLElement>(".layer-jumps")!;
        return {
          rim: getComputedStyle(nav, "::before").boxShadow, drawer: getComputedStyle(drawer).boxShadow,
          corner: getComputedStyle(nav).borderTopLeftRadius, drawerCorner: getComputedStyle(drawer).borderTopLeftRadius,
        };
      });
      expect(seen.rim).toContain("inset");
      expect(seen.drawer.startsWith(seen.rim)).toBe(true);
      expect(seen.corner).toBe(seen.drawerCorner);
    });
  });
}

test("the rows that ask another host name it in one short line, the full sentence one tap deeper, and nothing is asked", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => { const host = new URL(r.url()).hostname; if (ASKED_HOSTS.includes(host)) asked.push(r.url()); });
  await page.setViewportSize(LAPTOP);
  await openGlobe(page);
  await openLayers(page);
  const drawer = page.locator("#drawer");
  const rows = [
    { id: "layer-meteosat_0_infrared", host: "view.eumetsat.int", lines: 1,
      full: "Turning this on asks view.eumetsat.int for its pictures; until then your browser does not contact it." },
    { id: "layer-meteosat_iodc_infrared", host: "view.eumetsat.int", lines: 1,
      full: "Turning this on asks view.eumetsat.int for its pictures; until then your browser does not contact it." },
    { id: "layer-ships", host: "meri.digitraffic.fi", lines: 1,
      full: "Turning this on asks meri.digitraffic.fi for the ships; until then your browser does not contact it." },
    { id: "layer-cameras", host: "weathercam.digitraffic.fi", lines: 2,
      full: "Opening a camera asks weathercam.digitraffic.fi for its newest picture, so it sees your IP address and which camera and view; until then your browser does not contact it." },
  ];
  for (const { id, host, lines, full } of rows) {
    const line = drawer.locator(`#${id}-asks`);
    await line.scrollIntoViewIfNeeded();
    await expect(line, id).toContainText(host);
    const height = await line.evaluate((e) => e.getBoundingClientRect().height);
    expect(height, id).toBeLessThanOrEqual(16 * lines + 1);
    const card = drawer.locator(".layer-card", { has: page.locator(`#${id}`) });
    const sentence = card.locator("details.deeper").getByText(full, { exact: true });
    await expect(sentence, id).toBeHidden();
    await card.locator("details.deeper > summary").click();
    await expect(sentence, id).toBeVisible();
  }
  // The cameras' line still says what that host sees, before any press.
  await expect(drawer.locator("#layer-cameras-asks")).toContainText("your IP address");
  expect(asked).toEqual([]);
});

for (const { size, rows } of ROWS_ON_OPENING) {
  test(`at ${size.width} x ${size.height} the bar is one line and at least ${rows} whole rows show below it on opening`, async ({ page }) => {
    await page.setViewportSize(size);
    await openGlobe(page);
    await openLayers(page);
    const tops = await bar(page).getByRole("button").evaluateAll((buttons) => buttons.map((b) => Math.round(b.getBoundingClientRect().top)));
    expect(tops).toHaveLength(CHIPS.length);
    expect(new Set(tops).size).toBe(1);
    expect(await rowsOnOpening(page)).toBeGreaterThanOrEqual(rows);
  });
}

test("on a 360 px phone the six chips still sit on one line", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await openGlobe(page);
  await openLayers(page);
  const tops = await bar(page).getByRole("button").evaluateAll((buttons) => buttons.map((b) => Math.round(b.getBoundingClientRect().top)));
  expect(tops).toHaveLength(CHIPS.length);
  expect(new Set(tops).size).toBe(1);
});

test("at 400 % zoom the bar, which would cover half the drawer, sits at the list's top and scrolls away; back at a laptop's size it sticks again", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 256 });
  await openGlobe(page);
  await openLayers(page);
  const state = () => page.evaluate(() => {
    const drawer = document.querySelector<HTMLElement>(".drawer")!;
    const nav = drawer.querySelector<HTMLElement>(".layer-jumps")!;
    return { room: getComputedStyle(drawer).getPropertyValue("--jumps-h").trim(), height: nav.offsetHeight,
      barBottomBelowTop: nav.getBoundingClientRect().bottom - (drawer.getBoundingClientRect().top + drawer.clientTop) };
  });
  // No room is kept for it, and once the list scrolls it is gone from the drawer's top.
  expect(["", "0px"]).toContain((await state()).room);
  await page.evaluate(() => { document.querySelector<HTMLElement>(".drawer")!.scrollTop = 900; });
  expect((await state()).barBottomBelowTop).toBeLessThanOrEqual(0);
  // From the list's top, a chip still lands its place, now at the drawer's very top, with the focus on it.
  await page.evaluate(() => { document.querySelector<HTMLElement>(".drawer")!.scrollTop = 0; });
  await bar(page).getByRole("button", { name: "Wind", exact: true }).click();
  await expect(page.locator("#layers-wind")).toBeFocused();
  const placed = await page.evaluate(() => {
    const drawer = document.querySelector<HTMLElement>(".drawer")!;
    const section = document.getElementById("layers-wind")!.closest("section")!;
    return { offset: section.getBoundingClientRect().top - (drawer.getBoundingClientRect().top + drawer.clientTop),
      atEnd: drawer.scrollTop >= drawer.scrollHeight - drawer.clientHeight - 1 };
  });
  if (placed.atEnd) expect(placed.offset).toBeGreaterThanOrEqual(-1);
  else expect(Math.abs(placed.offset)).toBeLessThanOrEqual(1);

  await page.setViewportSize(LAPTOP);
  await expect.poll(async () => { const s = await state(); return s.room === `${s.height}px`; }).toBe(true);
  // The wider layout draws the drawer in again: measure once its entrance has finished, as on opening.
  await expect.poll(() => page.evaluate(() => document.querySelector(".drawer")?.getAnimations().every((a) => a.playState === "finished"))).toBe(true);
  await page.evaluate(() => { document.querySelector<HTMLElement>(".drawer")!.scrollTop = 1200; });
  const stuck = await state();
  expect(Math.abs(stuck.barBottomBelowTop - stuck.height)).toBeLessThanOrEqual(1);
});

test("a chip grows with its text, so a large minimum font size cannot clip its word", async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await openGlobe(page);
  await openLayers(page);
  // As a browser's minimum font size would: the words grow, the stylesheet's pixel sizes do not.
  await page.addStyleTag({ content: ".layer-jump { font-size: 30px !important; }" });
  const heights = await bar(page).getByRole("button").evaluateAll((buttons) => buttons.map((b) => b.getBoundingClientRect().height));
  for (const height of heights) expect(height).toBeGreaterThanOrEqual(30 * 1.2);
});

test("each chip keeps its short name and is described by the place it lands on", async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await openGlobe(page);
  await openLayers(page);
  const described: Record<Chip, RegExp> = {
    Fire: /^Fires and hot spots/, Clouds: /^Clouds every 10 minutes/, Photos: /^The picture underneath$/,
    Map: /^Names, borders and coastlines/, Wind: /^Weather in motion$/, Aircraft: /^In the air$/,
  };
  for (const chip of CHIPS) {
    const button = bar(page).getByRole("button", { name: chip, exact: true });
    await expect(button, chip).toHaveAccessibleName(chip);
    await expect(button, chip).toHaveAccessibleDescription(described[chip]);
  }
  // Chrome's own tree too, not only Playwright's reading: a description pointing at a row's switch gives its label.
  const cdp = await page.context().newCDPSession(page);
  const { root } = await cdp.send("DOM.getDocument", { depth: -1 });
  const { nodeIds } = await cdp.send("DOM.querySelectorAll", { nodeId: root.nodeId, selector: "#drawer .layer-jumps button" });
  const seen: { name?: string; description?: string }[] = [];
  for (const nodeId of nodeIds) {
    const { nodes } = await cdp.send("Accessibility.getPartialAXTree", { nodeId, fetchRelatives: false });
    seen.push({ name: nodes[0].name?.value as string | undefined, description: nodes[0].description?.value as string | undefined });
  }
  expect(seen.map((s) => s.name)).toEqual([...CHIPS]);
  CHIPS.forEach((chip, i) => expect(seen[i].description ?? "", chip).toMatch(described[chip]));
});
