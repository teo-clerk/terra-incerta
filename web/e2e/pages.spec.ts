import { expect, test } from "@playwright/test";

test("The Lab: seven toys, each playable", async ({ page }) => {
  await page.goto("/#/lab");
  for (const name of ["Search with pure noise", "The vanishing greenhouse", "The κ dial", "Cheat mode", "Animals or observers?", "Stale orbit", "Fringe counter"]) {
    await expect(page.getByRole("heading", { name: new RegExp(name.replace(/[?]/g, "\\?")) })).toBeVisible();
  }
  await page.getByRole("button", { name: "Search with noise" }).click();
  await expect(page.getByText(/noise vectors scored/)).toBeVisible();
  await page.getByRole("button", { name: "Cheat: switch the radius off" }).click();
  await expect(page.getByText(/With the radius off, precision reads/)).toBeVisible();
  const greenhouse = page.getByRole("slider", { name: "Greenhouse share f" });
  await greenhouse.fill("0.05");
  await expect(page.getByText(/the greenhouse is gone/)).toBeVisible();
  await page.getByRole("slider", { name: "Element age" }).fill("29");
  await expect(page.locator(".toy").filter({ hasText: "Stale orbit" }).getByText("footprint withdrawn")).toBeVisible();
});

test("The Lab's charts draw every line, bar and label in a colour that shows on the page", async ({ page }) => {
  await page.goto("/#/lab");
  await page.getByRole("button", { name: "Search with noise" }).click();
  await expect(page.getByText(/noise vectors scored/)).toBeVisible();
  // Move each slider off its end so the "now" markers are drawn inside the plots, not at an edge.
  await page.getByRole("slider", { name: "Exclusion radius" }).fill("2");
  await page.getByRole("slider", { name: "Element age" }).fill("10");
  const inks = await page.evaluate(() => {
    const marks = [...document.querySelectorAll(".chart polyline, .chart rect, .chart line, .chart circle, .chart text, .toy svg text, .toy svg rect")];
    return marks.map((el) => {
      const cs = getComputedStyle(el);
      const isText = el.tagName === "text";
      const filled = isText || el.tagName === "circle" || (el.tagName === "rect" && cs.fill !== "none");
      const paint = filled ? cs.fill : cs.stroke;
      const shown = Number(cs.opacity) > 0 && (filled || parseFloat(cs.strokeWidth) > 0);
      return { tag: el.tagName, text: el.textContent?.slice(0, 30), paint, shown, clip: !!el.closest("clipPath") };
    }).filter((m) => !m.clip);
  });
  expect(inks.length).toBeGreaterThan(100);
  // Black, nothing, or the colour of the page or the toy behind it all read as missing.
  const unseen = new Set(["none", "rgb(0, 0, 0)", "rgb(28, 28, 30)"]);
  expect(inks.filter((m) => unseen.has(m.paint) || !m.shown)).toEqual([]);
});

test("The Arena: every row, the skipped one says why, and the synthetic banner is shown", async ({ page }) => {
  await page.goto("/#/arena");
  await expect(page.getByRole("note").getByText("Synthetic world.")).toBeVisible();
  await expect(page.locator("tbody tr").first()).toBeVisible();
  await expect(page.getByText(/Skipped: no encoder of our own is trained yet/)).toBeVisible();
  await expect(page.getByText("the leakage row minus the reference: must be positive").first()).toBeVisible();
  await expect(page.getByRole("group").filter({ hasText: "How to read the table" })).toBeVisible();
  await expect(page.getByText("Row 11 scores higher").first()).toBeVisible();
  await expect(page.getByRole("cell", { name: "p_at_k" })).toHaveCount(0);
});

test("The Arena fits a phone: each row is a card, with no sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#/arena");
  await expect(page.locator("tbody tr").first()).toBeVisible();
  const overflow = await page.evaluate(() => [...document.querySelectorAll(".table-wrap")].map((e) => e.scrollWidth - e.clientWidth));
  expect(overflow.every((d) => d <= 1)).toBe(true);
  await expect(page.locator("tbody tr").first().locator("td[data-label='P@100']")).toBeVisible();
});

test("About lists every source with its licence, the code's licence, and what the page sends where", async ({ page }) => {
  await page.goto("/#/about");
  await expect(page.getByRole("heading", { name: "Sources and licences" })).toBeVisible();
  await expect(page.getByText(/Orbital elements: CelesTrak/)).toBeVisible();
  await expect(page.getByText(/OpenStreetMap contributors/)).toBeVisible();
  await expect(page.getByText(/processed by ESA; read from Element 84 Earth Search on AWS/)).toBeVisible();
  await expect(page.getByText(/U.S. Geological Survey's earthquake feed, in the U.S. public domain/)).toBeVisible();
  await expect(page.getByText(/Launch data: The Space Devs, Launch Library 2/)).toBeVisible();
  await expect(page.getByText(/NIFC \/ WFIGS/)).toBeVisible();
  await expect(page.getByText(/Active fire data: NASA FIRMS \(LANCE, ESDIS\)/)).toBeVisible();
  const floods = page.getByRole("listitem").filter({ hasText: "Observed flood extents" });
  for (const words of ["read from the Portolan mirror on Source Cooperative", "Free, full and open access, with the source named",
    "Credit: Copernicus Emergency Management Service (© European Union), with each extent’s activation id, for example EMSR936",
    "not a complete archive: the source begins at EMSR656 (March 2023)", "not a live measurement"]) {
    await expect(floods).toContainText(words);
  }
  await expect(page.getByText(/so not official material/)).toBeVisible();
  await expect(page.getByText(/GDACS \(UN OCHA\/UNOSAT, EC JRC\/ECHO\), made automatically and not reviewed by human experts/)).toBeVisible();
  await expect(page.getByText(/your browser never contacts those sources/)).toBeVisible();
  await expect(page.getByText(/free software under the MIT licence/)).toBeVisible();
  await expect(page.getByText(/sets no cookies and runs no analytics/)).toBeVisible();
  // This build has no ArcGIS key, and says so (e2e-key/ for one that has).
  await expect(page.getByText(/asks Esri’s tile service without an account or a key\./)).toBeVisible();
  await expect(page.getByText(/also asks Esri \(server\.arcgisonline\.com\) for sharper pictures/)).toBeVisible();
  await expect(page.getByText(/so those hosts can tell the area, though the point itself is not sent/)).toBeVisible();
  await expect(page.getByText(/snapped to 0.05°, goes to Element 84 Earth Search/)).toBeVisible();
  await expect(page.getByText(/observatory's API/)).toHaveCount(0);
});

test("the built site answers a mistyped address with a way to the globe", async ({ page }) => {
  await page.goto("/404.html");
  await expect(page.getByText("Nothing is at this address.")).toBeVisible();
  // The site's own path: "/" in a local build, "/<repository>/" when the Pages workflow builds it.
  await expect(page.getByRole("link", { name: "Go to the observatory" })).toHaveAttribute("href", /^\/([\w.-]+\/)?$/);
});
