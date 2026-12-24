# Phase 2 of the fusion: ways of looking

The planning pass for phase 2 of `docs/plans/2026-11-fusion.md`, written 2026-11-22 after phase 1 was verified.

**How this phase started.** The plan asks for a planning pass before each phase after the first. On 2026-11-22 the author chose to proceed directly on `fusion` with conservative defaults, listed under "Default choices". Moving `main`, publishing and the public repository stay separate decisions.

## What a visitor gains

- **Console mode.** A switch in the header turns on a heads-up display (the view's centre, height, the clock, the look
  in use), monospace readouts and the Looks menu. Calm mode shows none of it.
- **Sensor looks.** Thermal, night vision, CRT and noir, ported from God's Eye View's four shaders, on the number keys
  and in the Looks menu while console mode is on. Each says it is a styled picture.
- **A real sky.** The 9,096 stars of the Yale Bright Star Catalogue over the ESO Milky Way glow. It is on in console
  mode and can be switched on from the Layers list.
- **A measured look.** "Thermal, measured": NASA's VIIRS brightness temperature, with a key in kelvin. It ships only if
  its gate passes (see Stage 4).

## Gates, checked before building

| Gate | Result |
|---|---|
| Yale Bright Star Catalogue licence | Read at the source on 2026-11-22. The CDS General Terms (updated 7 Jan 2026): "Datasets containing only Public Information are distributed under an Open Licence or ODbL … or CC-BY", and they "must be cited … by including … the DOI … as well as the source by mentioning the CDS service that supplied them", for example "CDS/VizieR". The ban on commercial use in the same text covers the CDS logos only. **Passes**, with the credit "Yale Bright Star Catalogue, 5th Revised Ed. (Hoffleit & Warren 1991), CDS/VizieR V/50". |
| ESO Milky Way panorama (eso0932a) | Read at the source on 2026-11-22. ESO's default licence is CC BY 4.0; photographer credits are covered and must stay unaltered and readable beside the image. **Passes**, with "ESO/S. Brunier" and the changes stated (stars removed, blurred, reprojected to cube faces: God's Eye View's processing, MIT). |
| God's Eye View code | MIT. Each ported file keeps the header line, gets a row in `docs/fusion/PORTING.md`, and About credits the project from the first port on. |
| JetBrains Mono (console readouts) | SIL OFL 1.1; self-hosted from `@fontsource-variable/jetbrains-mono`, loaded only when console mode is first turned on. Checked when installed. |
| Frame time with a look on | Measured on the laptop's Intel Arc (ANGLE GL), uncapped, at 1440 × 900 and at the 1.5× canvas: a look may add at most 2 ms to the median and must keep p95 under 16.7 ms. A look that fails loses taps until it passes. |
| Reduced motion | No flicker, scan-line movement, jitter or grain animation: the shaders' time stands still. |
| Keyed science pictures | A look over a layer with a key says the colours are changed and the key no longer applies. |
| Measured thermal look (stage 4) | Checked 2026-11-22 against GIBS. The WMTS capabilities (`epsg3857/best`) list `VIIRS_NOAA20_Brightness_Temp_BandI5_Day` (PNG, `GoogleMapsCompatible_Level9`, daily to 2026-11-22) and link its colormap `VIIRS_Brightness_Temp_BandI5` (v1.3: 255 visible colours, all different, 180–340 K in 0.6–0.7 K bins). Every colour used by four real tiles (zoom 3 and 9, mid and southern latitudes) is one of the colormap's; the far north in November is transparent (polar night). **Passes**: the page reads it value by value (`layers/value.ts`), on a host it already uses. |
| Privacy | No new host. The star catalogue and the Milky Way faces are served by the site and fetched only when the sky is switched on. |

## How it is built

### Stage 0: sources and pure rules (nothing visible changes)

- `SOURCES.md`: the two sky sources with what was read and when; JetBrains Mono.
- Ported pure modules, with their God's Eye View tests rewritten for vitest:
  - `web/src/sky/stars.ts` from `src/sky/stars.js` (RA/Dec to a unit vector, brightness from magnitude, size and
    alpha, B−V to colour).
  - `web/src/globe/renderHolds.ts` from the hold set in `src/renderGovernor.js` (a map of owners, so a double hold
    or release is harmless); used in stage 6.
- New pure modules, tests first: `sky/precession.ts` (J2000 to the mean equator of date, IAU 1976, so the stars sit
  where Cesium's TEME sky box puts them), `sky/cubeFace.ts` (a direction to a face and pixel, in the layout Cesium's
  `CubeMap` samples after its default `flipY`), and `looks/looks.ts` (the looks, their names, keys and the words that
  say they are styled).

### Stage 1: the looks

- `web/src/looks/shaders/{thermal,nightVision,crt,noir}.ts`, ported from `src/styles/*.js`, with these changes:
  - Offsets are in CSS pixels times the canvas's pixel ratio, so a look is the same size at 1×, 1.5× and 2×.
  - Thermal's 81-tap bloom and night vision's 121-tap bloom are cut until the frame gate passes (a 5 × 5 kernel at a
    wider step is the first try). Thermal's 25-tap blur stays if the gate allows it.
  - Invented numbers are dropped: thermal's temperature readout and frame counter, night vision's clock, REC dot and
    labels, and the fake scale bar. A styled picture shows no figures.
  - Under reduced motion the time uniform is frozen and the flicker, jitter, scan-line roll and moving grain stop.
- `web/src/looks/useLooks.ts` adds one Cesium `PostProcessStage` per look (public API), only one enabled at a time,
  and asks for frames while an animated look is on.
- The caption names the look ("Styled picture: thermal look, colours made from brightness, not temperature"), and the
  key plate says when a look changes a keyed layer's colours.

> **Stage 1 as built (2026-11-22).**
> - The four looks are `web/src/looks/shaders/*.ts` over a shared `common.ts` (hash, value noise, a CSS-pixel cell
>   snap). Thermal: 25-tap blur and a 25-tap bloom at 6 px (was 81 at 3 px). Night vision: a 25-tap halo at 10 px (was
>   121 at 4 px). CRT keeps its Bayer table as a constant. No HUD, numbers or labels in any of them.
> - Number keys 1–4 on the globe, 0 to turn off (console mode takes them over in stage 2). The plate says "Styled
>   picture: …", adds that the keys below no longer apply only when a key is drawn (`lookPlate`), and how to turn it off.
> - Cesium 1.146's shader comment stripper throws on a one-line `/** … */` block, which stopped the globe: the shaders
>   use line comments only, and a unit test holds that.
> - **Frame gate** (Intel Arc, ANGLE GL, vsync and frame limit off). The plan's measure (`frameStats`, frame to frame):
>   no look 0.50 ms median, p95 1.5; each look 0.50 median, p95 1.9–2.4 at 1440 × 900; 0.60 median, p95 1.9–2.2 at the
>   1.5× canvas (2160 × 1350). **Passes.** A stricter measure forcing the GPU to finish every frame (a 1-pixel
>   `readPixels`): +0.6–0.9 ms at 1×, +1.8–2.2 ms at 1.5×. Noir, which reads one texel a pixel, costs +1.8 there, so
>   that cost is Cesium's offscreen post-process pass, not the taps; fewer taps would not lower it.
> - e2e (`e2e/looks.spec.ts`): a key turns a look on (thermal reads grey), its plate, 0 restores the same pixels;
>   reduced motion freezes the picture, and motion allowed moves the grain (checked to fail with time left running).
> - God's Eye View is credited in About from this stage; `web/public/THIRD_PARTY_NOTICES.txt` is published with the
>   site and a unit test keeps it equal to the root file.

### Stage 2: console mode

- A header button, "Console mode" (`aria-pressed`), remembered in this browser (a per-viewer convenience).
- `data-mode="console"` on the root element: the console token block gets its own values (monospace readouts, a
  denser HUD) without changing calm mode.
- The HUD: view centre, height, clock in UTC, and the look; the Looks menu (None, the four looks, and "Thermal,
  measured" if it ships); number keys 0–5 on the globe. Leaving console mode turns the look off and the sky back to
  the visitor's own choice.

> **Stage 2 as built (2026-11-22).**
> - `ui/consoleMode.ts`: a small store (`useSyncExternalStore`), remembered as `eoatlas.console-mode` = "on"/"off",
>   off whenever storage cannot be read; it marks `data-mode="console"` and fetches JetBrains Mono the first time.
>   The header's "Console" switch (`aria-pressed`) shows on the globe page only; on a phone it keeps its icon.
> - `globe/ConsoleHud.tsx`: centre (the ellipsoid under the canvas centre, or "Off the Earth"), height and the UTC
>   clock (`globe/hudWords.ts`, tested), read at most every 200 ms after a frame; the looks as a radio group with
>   keycaps. Phone: across under the clock's row, chips with the chosen one filled blue. 761–1120 px: hidden while a
>   card is open.
> - The number keys choose a look only in console mode; leaving it resets the look during render, so no calm frame
>   carries one. Keys are 0–4 until the measured look (stage 4) decides on 5.
> - Found by the e2e: a small JetBrains Mono subset was inlined as a data: URI and blocked by `font-src 'self'`;
>   `vite.config.ts` now never inlines fonts.
> - The looks' e2e tests were made deterministic: they wait for a drawn Earth (two black reads agree too), check the
>   stages through the test hook (`lookStages`), and compare frames drawn in one task (no tile can arrive inside a
>   task). The freeze test still fails when time is left running under reduced motion.

### Stage 3: the sky

- `web/public/data/sky/`: `bright_stars.json` (235 kB) and the six Milky Way faces (61 kB), copied from God's Eye View
  with their provenance README.
- `web/src/sky/useSky.ts` draws the stars and the glow into six canvases in the browser and hands them to Cesium's
  public `SkyBox` (God's Eye View draws through Cesium internals, which phase 2 does not port). The face size follows
  the device (2048 px, or 1024 px on a phone or a low-memory device) so stars stay sharp without filling the GPU.
- Credits in About and in the globe's data attribution while the sky is on.
- An end-to-end test finds Sirius at its computed place on the screen.

> **Stage 3 as built (2026-11-22).**
> - `sky/placeStars.ts` (pure, tested): stars precessed to the date, placed on the face their direction falls on and
>   on a neighbour when the dot reaches its edge (`cubeFace.onFace`), σ turned from CSS pixels into face pixels from
>   Cesium's field of view (`starScale`); faces of 2048 px, or 1024 on a phone, a touch screen, Save-Data or ≤ 4 GB.
> - `sky/drawSky.ts`: the glow at 40 % (God's Eye View's level), drawn upside down because God's Eye View's faces are
>   uploaded without flipping rows and Cesium flips a canvas's; stars as Gaussian radial gradients added with
>   `lighter`. `sky/useSky.ts` fetches the eight files only when first switched on, composes one face a task, hands
>   the canvases to a public `SkyBox` (TEME axes, `SkyBoxVS`), shrinks them once Cesium has its cube map, and keeps
>   the credit in the data attribution while the sky shows.
> - Layers list: a "Sky" group with one switch, disabled and on in console mode ("On while console mode is on");
>   leaving console mode gives back the visitor's own choice.
> - Measured: the composition takes 128 ms (fetch 50, placing 15, six faces 63), 284 ms from the click to a drawn
>   sky at normal frame pacing; with the sky on, frames are median 0.6 ms, p95 2.1 uncapped. (With vsync and the
>   frame limit off, the yields between faces starve and it takes 16 s; that is the benchmark's flags, not a visit.)
> - e2e (`e2e/sky.spec.ts`): nothing fetched before the switch, the seven files from this site after it; Sirius at
>   the centre when aimed at its precessed place and missed at its J2000 place; the galactic centre brighter than the
>   north galactic pole (fails with the glow unflipped); the credits; console mode holding the switch. Aimed at 20°:
>   on the real GPU Sirius is centred from 4° to 40°; in the software renderer the tests use it is missing from the
>   centre at 8° and there at 20° (only those two were tried; cause not found).
> - The sky's row keeps the Layers list's rule (R1): an origin badge, its dates, and Producer, Licence and Data date
>   one tap deeper; the R1 test counts it with the registry's layers.
> - Full suite 61/61 in 3.0 min. In the run before, two Sentinel-2 tests (vegetation views; the fire's split) failed
>   once and passed when rerun alone and in the next full run: written down as load-sensitive, not changed.

### Stage 4: the measured look

- Gate: a NASA GIBS VIIRS brightness-temperature layer with a published palette that the page can read value by
  value (`layers/value.ts`), on a host the site already uses. If none fits, "Thermal, measured" waits, and this is
  written down.
- If it passes: a registry row in `configs/layers.yaml`, a key in kelvin, the look entry "Thermal, measured: VIIRS
  brightness temperature", and "Night, measured" pointing at the city-lights layer already there.

> **Stage 4 as built (2026-11-22).**
> - Registry row `viirs_brightness_temperature` (overlay, kelvin colormap, 375 m, daily, `lag_days` 1), from GIBS's
>   layer metadata (NOAA-20 VIIRS, band I5, ascending daytime passes, LANCE `VJ102IMG_NRT`) and LAADS's band table
>   (I5: 11.45 µm, imagery band). The day layer, so it shows the same passes as the day's true colour.
> - `legends.py` reads ranges open on the left (`(180.0,180.6]` → "180.0–180.6"; open ends as ≤ and >); `make
>   legends` added only the new colormap to `legends.json`.
> - `looks.ts`: looks have a kind. "Thermal, measured" (key 5) holds the registry layer on instead of a shader; its
>   plate says "Measured by VIIRS on NOAA-20", the day shown, and that the key below reads it in kelvin, or that its
>   tiles are failing. The styled thermal and night-vision plates point to their measured counterparts (key 5; City
>   lights at night in Layers): that is "Night, measured".
> - The hold is derived, not toggled (`layers/choice.ts`: `drawnSwitches`, `endsHold`): the layer is drawn and listed
>   on, locked with a note, while the visitor's own switches wait underneath; switching on another layer read on top
>   ends the look; None or leaving console mode gives the visitor's switches back as they were.
> - e2e: key 5, its plate and kelvin key, no post-process stage, the locked switch and its note, another overlay
>   ending the look (fails when it doesn't), the visitor's own switch surviving None, leaving console mode; calm
>   mode ignores 5. vitest: the published colormap read in kelvin and its abstentions.

### Stage 5: camera helpers

- From `src/cameraGroundGuard.js` the pure `groundClearanceDeficitM`, wired to the end of a flight over terrain. From
  `src/render/cesium/cameraControls.js` the pure coasting conversions, only if the coasting setting is used. The
  follow-distance clamp waits for phase 3, where something is followed.

> **Stage 5 as built (2026-11-22): measured, nothing ported.**
> - The ground guard was measured before porting, on the real GPU, with a temporary test hook (eye height minus
>   `globe.getHeight` under it): straight down at 400, 1,000 and 2,500 m over Lauterbrunnen, the Grand Canyon's river,
>   Yosemite Valley and the foot of the Eiger's north face, then the 3D tilt, sampled every frame. The eye never went
>   below the ground. Where the tilt would have taken it lower, Cesium's own collision detection
>   (`enableCollisionDetection` with TI's `minimumZoomDistance` of 150 m) held it at exactly 150 m (four of twelve
>   cases); once it dipped to 5 m for a frame during the 1.2 s tilt before being lifted. God's Eye View needs its guard
>   because its photoreal tiles hide the globe, so `globe.getHeight` answers nothing; TI draws Cesium's own terrain.
>   Every other arrival ends far above any ground: points at 1,200–2,400 km, sights at least 14.8 km above their
>   ground. `groundClearanceDeficitM` is therefore not ported.
> - The coasting conversions (`coastToInertia`, `inertiaToCoast`) are not ported: TI has no coasting setting, the
>   condition the plan set.
> - The follow-distance clamp waits for phase 3, where something is followed.

### Stage 6: draw only when something changes

- Last, as its own commit, with the full suite. `scene.requestRenderMode` with holds (a running clock, a flight, an
  animated look, loading tiles); the test hook asks for a frame before reading pixels or frame times.
- The landing clock runs (×60), so the saving is when the clock is paused or the visitor is reading a card. If the
  suite or the frame gate shows a cost, this stage is dropped and written down.
- **Pass mark, written before measuring (2026-11-22).** Measured first with a temporary hook, on the real GPU at
  normal frame pacing, the clock paused and nothing touched for 10 s, at 1440 × 900 and at the 1.5× canvas, in both
  modes: frames drawn, the page's main-thread busy share (CDP `TaskDuration`) and the GPU process's CPU time
  (`/proc`). It is built only if continuous drawing costs at least 5 % of a core on the main thread or in the GPU
  process while paused, and request-render mode cuts that by half or more. Below the mark it is dropped, with the
  numbers.

> **Stage 6 as built (2026-11-22).**
> - Measured against the mark first (temporary hook): paused and untouched, continuous drawing cost 7–10 % of a core
>   on the main thread and 18–22 % in the GPU process; request-render mode 2–3 % and 0.6–2.8 %. Passed.
> - `globe/renderHolds.ts` (pure, tested): holds kept by owner, and a wake that draws for at least 1 s and 6 frames
>   (Cesium draws a label's new letters two frames late). `globe/renderGovernor.ts` binds it: request-render mode,
>   `maximumRenderTimeChange` 0 (a running clock draws every frame), woken coarsely by any input on the page,
>   Cesium's events for layers, tiles, entities, data sources and the end of a camera move, a resize or visibility
>   change, and the globe view after each of its renders. A styled look whose grain moves holds it awake; under
>   reduced motion it does not. Idea from God's Eye View's `src/renderGovernor.js`, no code.
> - The test hook forces the frame it reads pixels from, and `missingLetters` and `shown` ask for frames; frame
>   stats gain `drawn`, a running total.
> - Shipped build on the GPU: paused and untouched, 0 frames in 10 s, main thread 2–3 %, GPU process 0.6–1.1 %; with
>   the clock running, unchanged (median 0.5 ms; p95 0.9 ms at 1×, 2.1 ms at the 1.5× canvas).
> - e2e (`e2e/render.spec.ts`), clock paused: the globe goes quiet, then the Satellites and Layers tabs, a layer
>   switch, its opacity, the sky and a look each draw frames with the camera untouched (fails with the wakes off);
>   a look whose grain moves keeps drawing untouched (fails with holds ignored). Full suite 64/64 in 3.7 min.
> - Also from the review of stage 4: an event's layers are recorded as held against the visitor's own switches, not
>   the drawn ones, so an overlay of theirs hidden under the measured look is not switched off by a later event.

## Default choices

- Calm mode keeps its plain black sky; the real sky is on in console mode and a switch in the Layers list.
- Looks are console-mode only; leaving console mode turns them off.
- The sky's faces are composed in the browser instead of baked offline (smaller downloads, a face size that follows
  the device). The Milky Way glow stays at J2000 (0.36° from today's equinox, inside its 0.4° blur); the stars are
  precessed to the date.
- Night vision and thermal looks keep their lens shape but show no numbers at all.

## Verification

`make check`; the Playwright suite (new tests: console mode on and off, a look and its caption, reduced motion
freezes it, the sky's Sirius, nothing fetched for the sky until it is switched on); screenshots at the four sizes
with console mode and each look; the frame gate on the GPU; code, React, accessibility and security reviews.

## Phase 2 as built (verification, 2026-11-22)

**Screenshots.** Console mode with each look (none, thermal, night vision, CRT, noir, thermal measured) at
1440 × 900, 1232 × 640 @2×, 820 × 1180 @2× and 390 × 844 @3×, on the real GPU. Every look draws at every size; the
display, its readouts and the radios fit; the measured look shows VIIRS with its key from 180 to 340 K. One fault:
on a phone the look's plate was hidden whenever the invitation showed, so nothing said the picture was styled. The
plate now takes the invitation's place while a look is on (`narrow.css`; e2e fails without the rule).

**Reviews** (code, React, accessibility, security, on `git diff 304c4e4..HEAD`): nothing critical or high.

Fixed:
- Star size now allows for the cube face's projection. A face pixel's angle shrinks towards the edges, by
  1 / (1 + u² + v²) along the line from the face's centre and by 1 / √(1 + u² + v²) across it, so each star is drawn
  as an ellipse stretched by those, round and the same size on the sky across the seams.
- `starScale` gives 1, not an infinite dot, for a canvas with no size yet.
- The star catalogue is refused if longer than 20,000 stars or with a place or magnitude off the sky.
- A failure to draw the sky is reported (`window.reportError`) as well as said on the page.
- `useSky`'s refs are written in an effect, not during render.
- The sky row shows "Drawing the sky…" or its failure only while the sky is asked for (it stayed beside a switch
  turned off). Its status, and the look's plate, are announced from live regions that stay mounted; turning a look
  off says "No look: the plain picture."
- A look that is no longer offered is turned off. A look that cannot be chosen yet is dimmed and says "not loaded",
  linked to its radio. The globe has `aria-keyshortcuts` (the plus key written `Plus`).
- The corner's plate gives way to an open drawer (any width) and, on a phone, to a card; a look then went unlabelled,
  and on a phone could not be turned off. The console's display now says what kind of picture the look makes, and on a
  phone a pill in the display's place names the look, says it, and turns it off while a sheet is open.
- On a phone the chosen chip has a ring as well as its fill, and the display scrolls past 45 % of the height.
- The sky's How sure says it is composed once, for the clock's date when first drawn: the clock is held to about two
  months, over which precession moves a star 8″, a twentieth of a 158″ face pixel, so recomposing is not needed.
- Comments: the governor's per-render wake does not cover a child that changes the scene on its own state; the sky's
  credit is rendered as HTML by Cesium and must stay a constant.

Written down, not fixed:
- The sky's fetch and image loads have no timeout (a stalled server leaves "Drawing the sky…" until the switch is
  turned off); an abort does not cancel the Milky Way downloads already started.
- In console mode the sky's switch is locked, so a failed sky is retried only by leaving console mode.
- `legends.py` parses NASA's colormap XML with the standard library at build time (expat's limits, a trusted host);
  `defusedxml` would close it.
- No hook tests for `useSky`, `useLooks` or `governRendering`; the sky, looks and render e2e tests cover them end to
  end.
- Any pointer move on the page wakes the globe for its one-second tail, even over a side panel.
- The console display computes the view's centre and height itself, as the globe view also does.
- Console mode is not kept in step between two open tabs until one is reloaded.
- The globe's accessible name is long and changes with console mode.
- Animated looks have no "hold still" short of None (or reduced motion); their flicker is under the flash thresholds.
- At 1120 px and narrower the console display gives way while a card is open. Between 760 and 1120 px the plate
  still shows; on a phone the pill takes over. A look cannot be chosen while a phone's sheet is open.
- On a phone the invitation is hidden while a look is on (the plate takes its place), so today's story is offered
  again only once the look is turned off.

**Checks.** `make check`: ruff clean, pytest 203, vitest 600, build, bundle audit clean. Playwright 65/65 in 6.5 min
(the machine's load average reached 18 from other work). Two earlier full runs under that load lost the render
tests and, once, two Sentinel-2 tests, all green when rerun alone. They also showed the grain-look test was weak at a
software renderer's slow frame rate: its window could count the key's own tail of six frames. It now counts past the
tail before asking the look to keep drawing, and still fails with the look's hold off. A confirming phone round
shows each look's plate in the invitation's place.

After the pill and the display's line (from a final review of the plate with a sheet or drawer open): `make check`
with vitest 601, and Playwright 64/65 at a load average of 20. The one failure, the Sentinel-2 seam test (code
unchanged by this phase), read the east tile right after waiting only for the west one; it now waits for each side
and passes alone.
