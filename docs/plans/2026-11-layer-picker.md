# Plan: choosing a layer made easy

## Context

On 2026-11-23, after the fusion was accepted, the author chose to improve layer selection on a laptop by adding small previews in the Layers drawer while keeping the calm glass look, starting with a small pass followed by a visual check.

What is known about the Layers drawer:

- 27 switches in 9 sections, in one scrolling list. Every row is text only: a title, a date line, a disclosure.
- Nothing shows what a layer looks like before it is switched on. The 13 "Read on top" rows are one at a time, so
  trying them means switching each on and waiting for its tiles.
- On a laptop the drawer is short. Measured in step 0 at 1232 × 640: the drawer is 388 px tall and shows **2 whole
  rows of 27**. Wind, ships, aircraft, GPS cells and cameras sit below 22 other rows.

The first pass adds a small picture in each row of the Layers drawer showing what that layer draws. Further layout changes wait for the checkpoint with real screens.

## What a row becomes

Each row already has an empty strip under its switch, 38 px wide and about 57 px tall. The picture goes there.

```
today                                       after stage 1
+--------------------------------------+    +--------------------------------------+
| (o ) Fires and hot spots (NASA       |    | (o ) Fires and hot spots (NASA       |
|      VIIRS, 375 m)        Measured   |    |      VIIRS, 375 m)        Measured   |
|      22 Nov 2026 · 375 m pixel       |    | +--+ 22 Nov 2026 · 375 m pixel       |
|      > What it is, and how sure      |    | +--+ > What it is, and how sure      |
+--------------------------------------+    +--------------------------------------+
```

- The picture is 38 × 38 px. Pressing it works the switch.
- The row keeps its height and the switch stays where it is, so the drawer shows no fewer rows than today.
- The bracketed part of a title is drawn quieter and in the date line's smaller size, so the short name stands out
  and long titles wrap onto fewer lines. The label's text stays exactly the same.
- Every word, every switch and every disclosure stays. Nothing is removed or renamed.

## Rules for this pass

1. **Calm glass stays.** No new colour, material or typeface. The picture uses the existing 10 px radius and hairline.
2. **Nothing is dropped.** No fact, feature, title, id or disclosure goes away.
3. **Privacy is unchanged.** The pictures are files that ship with the site. The browser asks no host for them and the
   CSP does not change. No picture or preview makes the browser contact EUMETView, Digitraffic, Panoramax,
   Element 84 or any other host before the press that names it.
4. **The landing page is unchanged.** Pictures load only while the Layers drawer is open. The landing budget tests stay.
5. **Honest.** The drawer says the pictures are examples and when they were made; the globe shows the newest data.
6. **No adsb.lol scan.** The aircraft and GPS pictures come from the committed sample feeds.
7. **Method.** Tests first, a reviewer after the code, local commits on `fusion`, never pushed. Playwright runs with
   `--workers=2` on the system Chromium, targeted specs only, never while `dist` is being rebuilt.

## Step 0: done on 28 Nov 2026 (no code changed)

Built, local preview, measured with a Playwright script. These counts are the "before" side of the checkpoint.

The first run measured the laptop and desktop drawers while they were still growing in (the entrance scales from
0.96 to 1, and the headless browser had not drawn the frame that ends it), so every length read 4 % short. The script
now waits for the drawer's animations to finish; the table below is the corrected run. The phone sheet was not
affected.

| | Laptop 1232 × 640 | Desktop 1440 × 900 | Phone 390 × 844 |
|---|---|---|---|
| Drawer height | 388 px | 648 px | 473 px |
| Whole rows visible | **2** | 4 | 2 |
| Row height (min / median / max) | 88 / 126 / 204 px | same | 88 / 126 / 202 px |
| List height | 4,414 px | 4,414 px | 4,266 px |
| Scroll to reach Wind (row 23) | 3,242 px | 2,982 px | 3,041 px |
| Scroll to reach Aircraft (row 25) | 3,620 px | 3,360 px | 3,403 px |
| Scroll to reach Sea surface temperature (row 5) | 388 px | 128 px | 287 px |

What the screens show:

- **The list is the bigger problem, not only the missing pictures.** It is 4,414 px tall in a 388 px window.
- Rows are tall because of text, not spacing:
  - Long titles wrap onto 2 or 3 lines, mostly their bracket ("(NASA VIIRS brightness temperature, 375 m)").
  - The date line wraps ("375 m / pixels").
  - Every row repeats "What it is, and how sure".
  - Ships and cameras carry 3 to 5 lines of privacy text.
  - Caveats, in orange, run up to 4 lines.
  - Each section opens with a 3-line note.
- The strip under each switch is 38 px wide and 60 to 150 px tall, so a 38 px picture fits without adding height.
- The Events drawer has the same pattern: long notes above the rows.
- The city view at 6 km came out flat grey in this capture. This may be tiles still loading under software
  rendering. It is not part of this pass; I recheck it at the checkpoint.

Consequences for stage 1:

- Pictures make rows recognisable; they will not make the list much shorter. The checkpoint offers the options that
  shorten it.
- Two things in this pass shorten it without dropping a word: the quieter, smaller bracket text, and step 6.

## Stage 1: a small picture on every row

### 1. Try the row with four pictures first: done on 28 Nov 2026, passed

Four pictures captured by hand from the app's own globe (fires, sea surface temperature, wind, aircraft), dropped
into their rows with the step 4 CSS injected into the built page.

| Laptop 1232 × 640 (2×) | Before | With the trial |
|---|---|---|
| Whole rows visible | 2 | 2 |
| Row height (min / median / max) | 88 / 126 / 204 px | 88 / 126 / 204 px |
| List height | 4,414 px | 4,370 px |
| Scroll to Wind / Aircraft / Sea surface temperature | 3,242 / 3,620 / 388 px | 3,198 / 3,576 / 366 px |

- No row grew; the two rows whose bracket wrapped onto a third line lost it (Smoke and Clouds every 10 minutes,
  about 148 → 126 px each, so the list is 44 px shorter).
- The four pictures can be told apart at 38 px: red fire dots on grey land, the warm and cold sea in false colour,
  white wind lines on dark sea, aircraft glyphs over green land.
- Pressing a picture worked its switch.
- What the capture needs, learnt here: aircraft and wind are drawn only near their feed's time, so the clock is
  paused and moved to the feed's `true_at` (wind + 3 h, between two steps); wind draws still lines under reduced
  motion, so no second browser context is needed; fires read best on the day side.

### 2. Make the pictures (`web/scripts/layer-thumbs.mjs`, `make thumbs`)

A maintainer step that uses the network, like `make legends`. It photographs **the app's own globe** with each row
switched on, so each picture shows what this app really draws. The script asks EUMETView and Digitraffic once each,
from the maintainer's machine, as the feed jobs do; no visitor's browser does.

- Reuse `web/scripts/brand-images.mjs`: its local-only guard, its browser context and the test hook
  `window.__eoatlas` (`lookFrom`, `tilesLoaded`, `clockMs`, `jumpDays`, `shipsDrawn`, `aircraftDrawn`, `gnssDrawn`,
  `camerasDrawn`, `skyDrawn`, `aimAtSky`).
- One table in the script, one line per row: the place, the height, the clip size, and **what must be off**. The
  layers on by default cover others (the daily picture covers the cloudless mosaics and Natural Earth), so each base
  row is captured with the layers above it off, and every row with names and borders off.
- **Clip:** picture layers are a 152 × 152 px area at 1× (the canvas is capped at 1.5×, so a 2× or 3× capture would
  only be upsampled). Rows drawn as small marks (ships, aircraft, cameras, GPS cells) use a 76 × 76 px area so a
  mark is still visible at 38 px.
- **Clock:** the clock is paused for every row. Rows drawn from a sample feed (wind, aircraft, GPS cells, cameras)
  are moved to the feed's `true_at`. Daylight-only and night-only rows are moved to a past hour when their place is
  in daylight or at night.
- **Sky:** captured with `aimAtSky`, not the middle of the globe.
- **OpenStreetMap:** not captured. Its tile policy forbids offline use and bulk download, and I have not verified
  the licence on the tiles' cartography. This row gets a small drawing in the app's own tokens
  (`osm_reference.svg`), and the drawer says so.
- It writes `web/src/layers/thumbs.json`: the day the pictures were made and each row's file. A row that fails stops
  the run and is named.
- I look at all 27 on one contact sheet and retake any that is blank, shows a stray mark or misses its subject.
- Budget: each file under 12 kB, all under 250 kB. No new dependency (Playwright writes the JPEG).

### 3. Licences (checked against `SOURCES.md` and `configs/layers.yaml`)

| Source | Rows | A bundled sample picture |
|---|---|---|
| NASA and NOAA open data (GIBS layers, the three-satellite cloud row, GFS wind) | 14 | allowed; credit already in each row |
| CC BY 4.0: ESA WorldCover, EOX cloudless 2016 and 2017, EUMETSAT Meteosat (2), Digitraffic ships, Fintraffic cameras, the sky (ESO/S. Brunier Milky Way; Yale Bright Star Catalogue) | 8 | allowed with the credit the row already carries; Meteosat's names the year |
| Natural Earth | 2 | public domain |
| adsb.lol (ODbL 1.0) | 2 | a produced work; carries the attribution the row has |
| OpenStreetMap | 1 | not captured; a drawing |

`SOURCES.md` gets a short section: what the pictures are, the day they were made, their credits, and why the street
map's is drawn. About's sources list says the small pictures are examples made from the same sources.

### 4. Show them (tests first)

- `web/src/layers/thumbs.ts`: `thumbOf(id)` gives the picture's address or nothing; `madeOn` gives the day.
- `web/src/layers/titleParts.ts`: splits a title at its trailing bracket. The label's text stays the same string.
- `web/src/globe/LayerThumb.tsx`, in the drawer's lazy chunk: a second `<label htmlFor>` for the row's switch holding
  `<img alt="" width="38" height="38" loading="lazy" decoding="async">`. A row with no picture keeps the empty strip.
- Wire it into `LayerCard` (`globe/LayerList.tsx`) and the six hand-written rows: `sky/SkyRow.tsx`,
  `wind/WindRow.tsx`, `ships/ShipsRow.tsx`, `gnss/AirRows.tsx` (two rows), `cameras/CamerasRow.tsx`.
- CSS in `styles/globe.css`: `.layer-card` becomes a two-column grid (38 px strip, text). The title line spans both
  columns and is unchanged; the picture sits in the strip under the switch; the 50 px left margins on `.layer-line`,
  `.caveat` and `.deeper` become the grid's second column. The order in the page and for the keyboard is unchanged.
- One sentence at the foot of the Layers drawer (not at its top, where it would cost a row): "The small pictures
  were made from this globe on <day>; the street map's is a drawing. The globe shows the newest data."

### 5. Tests

- **Unit (vitest):** every listed registry row (`listed()` in `layers/choice.ts` over `public/data/layers.json`) and
  the six hand-written ids has an entry in `thumbs.json` and a file on disk within the size budget, so a new layer
  cannot ship without a picture. `titleParts` cases. The contrast test (`styles/materials.test.ts`) covers the
  quieter bracket text.
- **e2e (one new spec):** every row in the Layers drawer shows a loaded picture; pressing a picture works its switch;
  the landing page requests nothing under `data/thumbs/`; the row labels keep their exact names; at 1232 × 640 the
  drawer shows at least as many rows as before.
- **Existing tests that pin these rows** and must stay green unchanged: `globe.spec.ts` (walks every `.layer-card`),
  `frames.spec.ts`, `meteosat.spec.ts`, `render.spec.ts`, `wind.spec.ts`, `ships.spec.ts`, `cameras.spec.ts`,
  `aircraft.spec.ts`, `gnss.spec.ts`, `sky.spec.ts`, `landing.spec.ts`, `drawer.spec.ts`. If the second label changes
  how a row is found by its name, the picture becomes a plain pressable image instead and the names stay.

### 6. At most one layout fix, chosen from step 0

Step 0 showed 2 rows at 1232 × 640, so this fix is in. While a drawer is open,
it may use the 64 px the bottom-left corner reserves, because that corner is already hidden then
(`.has-drawer .hud-corner { display: none }`). It is done only if nothing else ends up under the drawer. Regrouping
sections, a picture-tile picker and anything that moves facts wait for the checkpoint.

## Checkpoint

- Before and after screens side by side at laptop size, and the counts table.
- The command to preview it locally: `make web-build`, then `cd web && npx vite preview` (127.0.0.1:4173).
  It runs on the committed sample feeds. Today's data needs `make refresh SKIP=air`; afterwards the samples are
  restored with `git restore web/public/data/feeds web/public/data/elements.json` and a rebuild.
- Options considered at the checkpoint: picture tiles (three across) for the
  one-at-a-time groups; a shorter list with jump chips; or stopping here.

## Not in this pass

- A new look, a tour, presets or a command palette.
- Regrouping the nine sections, or moving ships, aircraft and cameras between Layers and Events.
- The marks on the globe (the mass of fire dots, small aircraft glyphs, white wind over cloud).
- Previewing a layer on the globe by pointing at its row (it would fetch tiles, and for four rows contact a host,
  before any press).
- Publishing or pushing anything.

## Critical files

- New: `web/scripts/layer-thumbs.mjs`, `web/public/data/thumbs/` (26 JPEGs and `osm_reference.svg`),
  `web/src/layers/thumbs.json`, `web/src/layers/thumbs.ts`, `web/src/layers/titleParts.ts`,
  `web/src/globe/LayerThumb.tsx`, one e2e spec, their unit tests.
- Changed: `web/src/globe/LayerList.tsx`, the five row files above, `web/src/styles/globe.css`, `Makefile`
  (`thumbs`), `SOURCES.md`, About's sources list, `DESIGN.md` (the row).

## Verification

1. `make check` (lint, Python tests with coverage, vitest, bundle audit).
2. `make web-build`, then the targeted specs listed above with `--workers=2`.
3. **Pass or fail:** at 1232 × 640 the drawer shows at least 2 whole rows (step 0), and the scroll distances to
   Wind, Aircraft and Sea surface temperature are no longer than 3,242, 3,620 and 388 px.
4. Screens of the Layers drawer at the three sizes of step 0, plus reduced transparency and `contrast: more`. One
   round of fixes, one confirming round.
5. A keyboard walk of the drawer: the order, the focus ring and every switch's spoken name are as before.
6. Code, React and accessibility reviews; findings fixed or written down.
7. Local commits on `fusion` per step.

---

# Stage 2: a shorter list (chosen at the checkpoint, 28 Nov 2026; built 1 Dec 2026)

At the checkpoint the author chose "Shorter list": jump chips at the top of the drawer, shorter section notes, and the
privacy text one tap deeper, with no fact removed. Shortening text alone saves about 200 px of a 4,400 px list. The
real gain is the bar: six places in the list, each one press away from anywhere in it.

## What was built

- **The jump bar** (`web/src/globe/LayerJumps.tsx`, `web/src/layers/jumps.ts`): one line of six chips, Fire, Clouds,
  Photos, Map, Wind and Aircraft, in the list's order.
  - Six chips, not eleven: eleven need two lines, which would cost a whole row on every screen.
  - Each chip is named after where it lands, so none claims "live" for a three-hourly still or "weather" for sea ice.
  - A press scrolls only the drawer (`scrollTo`, never `scrollIntoView`, which also scrolls clipped ancestors), puts
    the place just under the bar, and moves the focus there with `preventScroll`. A row focuses its switch; a section
    focuses its heading (`tabIndex={-1}`).
  - Smooth unless motion is reduced. A line above the place can change height during the glide (a frame's age
    ticking onto a second line), so once `scrollend` comes the place is aimed at once more, unless the reader's own
    wheel, touch, press or key took the glide over first (`afterGlide`).
  - The bar's height is written as `--jumps-h` on the drawer, and `scroll-padding-top` keeps Tab and Shift+Tab from
    leaving the focus under it (WCAG 2.2 SC 2.4.11). It is read with `offsetHeight`: the drawer scales in as it
    opens, and a scaled box reads short (35 px for 38).
  - The bar is in the drawer's own glass, sticks to its top edge across its whole width, and redraws the drawer's
    rim over itself (an inset shadow paints beneath children, so the bar hid the rim; plain with more contrast).
    In forced colours each chip gets a 1px outline and the hairline a system colour.
- **The two long section notes** ("Read on top", "The picture underneath") are one-line disclosures. Each old note
  is one tap deeper, word for word.
- **The privacy lines** of the rows that ask another host (the two Meteosat rows, ships, cameras) are one short line
  that still names the host beside the switch before any press. Each full sentence moved, word for word, to the top
  of the row's "What it is, and how sure". The hosts asked, when they are asked, the CSP, About and `SOURCES.md` are
  unchanged.

## Departures from the plan above

- **Map lands on its first row** (`natural_earth_names`), not on the "Names and borders" heading. Landing on the
  heading put the heading and its note in the room of a row, and the landing showed one row fewer than the list did
  before.
- **The note's id is on the whole text (`<p>`), not on a span in the summary.** With the id on the summary, Chrome's
  accessibility tree gave the one-at-a-time switches only the short line as their description. A description is read
  from hidden text too, so with the id on the whole text they hear the whole note, exactly as before (checked in
  Chrome's tree through CDP `Accessibility.getPartialAXTree`, and pinned in `jumps.spec.ts`).
- **The cameras' line** reads "Opening a camera shows weathercam.digitraffic.fi your IP address" (two lines at most),
  so it still says what that host sees before any press.

## Measured (whole rows below the bar; before = the list today with that place at its top)

| | 1232 × 640 | 1440 × 900 | 390 × 844 | 360 × 800 |
|---|---|---|---|---|
| On opening | 2 / 2 | 4 / 4 | 3 / 3 | 2 / 2 |
| Fire | 3 / 3 (sea surface temperature in view) | 5 / 5 | 3 / 3 | 3 / 3 |
| Clouds | 2 / 2 | 4 / 4 | 2 / 3 | 2 / 2 |
| Photos | 1 / 1 | 3 / 3 | 2 / 2 | 2 / 2 |
| Map | 2 / 2 | 4 / 4 | 3 / 3 | 2 / 2 |
| Wind | 2 / 2 | 4 / 4 | 2 / 2 | 2 / 2 |
| Aircraft | 2 / 2 | 3 / 3 | 2 / 2 | 2 / 2 |
| List height | 4,444 → 4,200 (−244) | −244 | 4,230 → 4,036 (−194) | 4,462 → 4,200 (−262) |

The bar is one 38 px line at every size. Wind and Aircraft, 3,162 and 3,540 px down the list before (measured at
1232 × 640 after stage 1), are one press each. Date lines wrap differently by clock time, so the list's height is a before-and-after count, not a test.

## Root causes found on the way

- `thumbs.spec.ts` ("every row loads its picture") timed out: `scrollIntoViewIfNeeded` waits for two stable frames,
  about 1 s per row under software rendering, and there are 27 rows. The test now scrolls the drawer itself and
  awaits each image's load or error (about 20 s). The drawer's blur was suspected first; measurement ruled it out.
- `cameras.spec.ts`: between 00:00 and 02:30 UTC an old picture's line names the day before; the pattern allows it.
- `frames.spec.ts:120` fails on the stage 1 build too: it depends on the date. `gnss.spec.ts:60` is occasionally
  flaky. Neither touches the drawer.

## Verification (1 Dec 2026)

- `make check`: ruff clean, pytest 688, vitest 149 files / 1,159 tests, build, bundle audit 0 found.
- e2e on the built site, `--workers=2`, system Chromium: `jumps` 16/16 (including forced colours at 360 px, the
  room kept for the bar while the drawer is drawn scaled, the rim with and without more contrast, the section ids
  in the drawer's order, and the switches' whole descriptions); `thumbs`, `ships`, `cameras`, `meteosat`, `sky`
  20/20; `globe`, `drawer`, `wind`, `aircraft`, `landing`, `looks` 64/64; `render`, `gnss`, `frames` 11/12 (the
  date-dependent `frames:120`).
- Screens before and after at 1232 × 640 (open, scrolled, reduced transparency, more contrast, forced colours, the
  Map landing), 1440 × 900, 390 × 844 and 360 × 800 (also in forced colours).
- Keyboard walk: the bar comes first; a chip press moves the focus to its place, right at the bar's bottom;
  Shift+Tab after a landing stays clear of the bar; every switch's name and description are as before, apart from
  the shorter asks lines.
- Code, React and accessibility reviews (Codex, Gemini through Antigravity, and Claude's own React and accessibility
  reviewers). Fixed: the bar's height under the drawer's scale, the descriptions, the rim with more contrast, forced
  colours. The rest is written down below.

## Closed on 2 Dec 2026 (round 3)

- **400 % zoom.** Measured at 320 × 256 CSS px: the drawer shows 143 px, and the two-line bar took 68 px of it (48 %).
  The bar now sticks only while it covers at most a quarter of the drawer (`barSticks`, `MAX_BAR_SHARE = 0.25` in
  `layers/jumps.ts`, measured by a ResizeObserver on the bar and the drawer). Past that it sits at the list's top and
  scrolls away, `--jumps-h` is 0, and a chip lands its place at the drawer's top. Every other measured size keeps the
  sticky bar: 616 × 320 (200 % zoom) 21 %, a phone on its side (844 × 390) 22 %, 640 × 512 13 %, the laptop 9 %, and a small phone (320 × 568, no zoom) 21 %, where the bar
  wraps to two lines but keeps sticking. The cost: at 400 % zoom the bar is only at the list's top, so after a jump
  the way back to it is scrolling up. A
  bar that scrolls sideways was turned down again: it would hide Wind and Aircraft, the reason for the bar.
- **Chip names and their places.** Each chip keeps its short name and is described by the place it lands on: its
  `aria-describedby` points at the target, a heading or a row's switch, whose name is the row's title. Chrome's own
  tree reads "Photos", described as "The picture underneath"; "Fire", described as "Fires and hot spots (NASA VIIRS,
  375 m)". The spec pins Chrome's tree through CDP as well as Playwright's reading.
- **Chip height.** A chip is 26 px from its 16 px line (unitless line-height) and 5 px padding, not a fixed height,
  so a large minimum font size grows it instead of crowding its word.
- **`frames.spec.ts:120`.** The orbit data's own note shares the class `clock-note` and shows at "now" once the
  committed orbit catalogue is a few days old ("From 29 Nov the orbit data is too old…"). The test now selects the
  frames' note only. The app was right.
- The unit test reads `layers.json` relative to its own file.

## Open

- The way back to the bar is Shift+Tab or scrolling up.
- Photos is a section chip and always shown; if no base layer were listed its section would be missing and the
  press would do nothing. Not possible with today's registry; the spec's section-id test would fail first.
- A held switch (the console's "Thermal, measured" look) is disabled and cannot take the focus; no chip lands on one.
- If the window crosses the quarter threshold during a glide, the glide's end re-aims from the new state; a glide
  the reader took over is left where it stops.
- Smaller test notes: "each chip lands" runs with reduced motion only (the glide has its own two tests); the wheel
  test relies on the glide taking about 1.5 s.
- Next levers if the list still feels long: date lines that wrap, "What it is, and how sure" on every row, the
  orange caveats, the Events drawer's long notes.
