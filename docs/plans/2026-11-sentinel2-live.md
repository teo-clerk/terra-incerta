# Plan: live 10 m Sentinel-2, phases 2 to 5 (done)

Built 2026-11-14 to 2026-11-16. Kept as the record of what was planned and what changed during the build.

## Where things stand (2026-11-15)

Phases 0 and 1 are done:
- `web/src/sentinel2/` holds our own COG reader, UTM (Krüger), the broker with its byte budget, the worker pool and the duck-typed Cesium provider (raw RGBA).
- Scenes are chosen by their SCL mask over a 20 km box.
- The point card's SceneSection draws true colour on request.

Checks: `make check` and 41/41 Playwright tests are green. A live run on the real archive drew Rome at 4.6 MB (desktop) and 1.8 MB (phone).

Code facts the next phases build on:
- `render.ts` draws one mode (`"true"`) from one 8-bit raster (TCI). `Sampler` is generic over u8/u16 and samples.
- `SceneTiles.tile(rect, mode)` opens one asset, and `open()` insists on `bytesPerSample === 1` and 3 samples.
- `JobRaster` already carries `bytesPerSample`, `predictor` and a per-raster control grid, and `decode.ts` handles 16-bit with predictor 2.
- `stac.ts` already parses `red`, `nir`, `nir08`, `swir22` and `scl`, with reflectance scale 0.0001 and offset −0.1 or 0.
- `useScene` builds one layer per session. The broker, pool and tiles live for the session, so a second layer (another mode or the other date) can share them.
- `useImagery.ts` already swaps a layer only once the new one has loaded (`tileLoadProgressEvent`).

## Phase 2: three ways to see a place (true colour, vegetation, infrared)

> **Built 2026-11-15.**
> - Changed after review and the live run:
>   - The infrared stretch is 0–0.5 with gamma 1.2, because 0.4 / 1.4 turned leaves neon.
>   - The ground atmosphere and fog are not drawn while the picture is on screen (Cesium's exposure curve washed it out by a third).
>   - Probes take the view explicitly.
>   - Displaced layers are kept until the newest view loads.
>   - Per-pixel allocations were removed, roughly halving draw time.
> - Deferred: Uyuni choosing scenes by the tile's cloud cover.

**Goal.** On the point card, a three-way switch: True colour, Vegetation (NDVI), Infrared (SWIR).
- Clouds are hatched in the vegetation view.
- A key plate on the globe reads the value under the cursor.
- On phones, the card gives the value at the point.

**Modes, in `sentinel2/bands.ts` (pure, tests first):**

| Mode | Assets | Finest | Clouds |
|---|---|---|---|
| `true` | `visual` (TCI, 8-bit ×3) | 10 m | Real, never masked |
| `vegetation` | `red` B04, `nir` B08 (10 m, u16), `scl` (20 m) | 10 m | Hatched where SCL ∈ {0, 1, 2, 3, 8, 9, 10} |
| `infrared` | `swir22` B12, `nir08` B8A (20 m), `red` B04 read at its 20 m overview | 20 m | Real (SWIR sees through smoke, not cloud) |

- **Formulas.** Reflectance = DN × scale + offset, and DN 0 means nodata. NDVI = (nir − red) / (nir + red), and is undefined when nir + red ≤ 0.
- **Infrared stretch.** Reflectance 0–0.4, gamma 1.4, to 0–255, as R = B12, G = B8A, B = B04. This is the standard composite: burn scars red-brown, vegetation green, water near black, active fire bright orange, snow cyan.
- **NDVI palette** (`palette.ts`): a ramp from −0.2 to 0.9. Its stops build a 256-entry lookup table, and the same stops draw the key, so the key and the pixels cannot disagree.
- **Hatching.** Stripes are drawn in the global pixel coordinates of the Cesium level, `(x + y) mod 8 < 2`, so they line up across tile seams. They are translucent grey, and the ground under them is not drawn.

**Rendering:**
- `render.ts` takes `rasters: Partial<Record<AssetRole, Raster>>` plus the tile's global pixel origin. Each raster has its own level and control grid, because 10 m and 20 m files have different overviews.
- Reflectance bands are sampled bilinear over valid neighbours; SCL is sampled nearest.
- `trueColour` is unchanged.
- Bilinear sampling skips nodata neighbours, which fixes the dark fringe at the scene's nodata edge for the new modes.

**Tiles:**
- `SceneTiles.tile(rect, mode)` loops over the mode's assets.
- Each asset opens with its own expected samples and bytes per sample: TCI 3×u8, bands 1×u16, SCL 1×u8.
- A mode whose finest resolution is 20 m chooses its level at `max(groundRes, 20 m)`.
- `levelRange` uses the mode's finest resolution.
- The job carries all of the mode's rasters, and affinity uses the first asset's first block.

**Value under the cursor (never fetches):**
- `Broker.peek(href, level, tx, ty)` returns the cached compressed block or null.
- `SceneTiles.probe(lat, lon, mode)` takes, for each asset, the finest level whose block under the point is cached. It sends a `probe` message to the pool, which uses the same decode cache, and gets back the raw values. It returns null when nothing is cached.
- `words.ts` turns the result into text:
  - "NDVI 0.71 · 10 m pixel · vegetation by the scene's mask";
  - "B12 0.31 · B8A 0.22 · B04 0.12 · 20 m";
  - in true colour, only the mask class ("cloud, high probability"). The coarse SCL overview read during screening is enough for that, and the reading says its pixel size.

**UI:**
- **SceneSection:** a radio-group mode switch with a one-line "what you are seeing" for each mode. A mode whose assets are missing in this scene is disabled, with the reason. On phones (no hover), "At the point: …" uses the same probe.
- **useScene** gains `mode`. Changing mode adds a new layer above the old one and removes the old one once `tileLoadProgressEvent` reaches 0, or after 10 s. The swap logic is extracted from `useImagery.ts` into `globe/swap.ts`.
- **`sentinel2/SceneKey.tsx`:** a plate in the plates column while the scene is on screen. It shows "Sentinel-2C · 31 OCT 2026", the mode's key (the NDVI ramp, or infrared swatches marked typical colours), the hatching swatch "no evidence (cloud, shadow, cirrus)", and the reading under the cursor via `useHoverPoint`. NowShowing then mentions the live picture.
- **`place/sights.ts`:** `picture?: { mode; choose?: "scene" }`.
  - Etna opens in infrared (the lava flows).
  - Rondônia opens in vegetation.
  - Uyuni chooses by the scene's cloud cover, because SCL calls salt cloud and would reject every scene.

**Tests:**
- vitest: band maths, palette and key agreement, stretch, hatch alignment across two neighbouring tiles, multi-asset jobs at mixed resolutions, the u16 decode of the real B12 oracle tile, the probe reading cached blocks only, and `peek`.
- Fixtures: `s2fixtures` writes planted u16 `red`, `nir`, `nir08` and `swir22` COGs. The quadrants are vegetated (NDVI 0.8), bare (0.1), water (−0.3) and burnt (high SWIR, low NIR).
- e2e:
  - switching to Vegetation colours each quadrant as the palette says;
  - the cloud box is hatched;
  - the key plate shows, and hovering reads "NDVI 0.80";
  - Infrared turns the burnt quadrant red;
  - the byte counter still equals the bytes served;
  - no request goes out before the press.

## Phase 3: fires, before and after, and how badly it burned

> **Built 2026-11-16.**
> - Departures from the text below:
>   - Two STAC searches (one per window), not one over their union: a 24-scene page newest first may never reach the before window.
>   - The split views are True colour and Infrared (two layers, LEFT/RIGHT); Burn severity is a third view, alone.
>   - The burned area is measured lazily, the first time severity is shown.
>   - The value under the cursor is given in severity only, not in the split views.
>   - Unburned is drawn at alpha 96, so scars stand out over the globe.
>   - `session.ts` holds what useScene and usePair share; there is no single `useSceneSession`.
> - Fixed after the code, React and security reviews: the before search is filtered by the after scene's grid:code (and its epsg and window checked); the divider owns `splitPosition` (dragging no longer re-renders the globe view), starts at 0.5 before the layers are added, keeps its place across severity, is reachable from the card ("Move it with the keys"), names both dates and a hidden side in its value text, has a 44 px touch strip with `touch-action: none` and a focus ring on the strip; the burn result and stops are announced; a failed burn count can be retried; the severity key and ground-clear follow the after picture only; a feed refresh no longer cancels the fly-in; pools close if laying fails; polar boxes ask nothing; one picture is capped at 1,000 requests; the privacy texts say the IP address reaches Element 84 and Amazon.
> - Written down, not fixed:
>   - Decoded memory per job is bounded by tile counts, not the byte budget: a deflate bomb inside E84's bucket could exhaust a worker. Bound tiles × raw size per job and decode with limited concurrency (Phase 5, with routing by block).
>   - No debounce before a session starts and no byte budget across sessions, so flicking through fires after consent searches each one.
>   - The STAC answer's size is checked only via Content-Length; a 206 body is buffered before its length is checked and Content-Range is not read.
>   - Overview sizes are not required to shrink, and the transform's resolution and origin are not range-checked (bounded by the header cap and budget).
>   - `window.__eoatlas` ships in production (read-only; CSP is `script-src 'self'`).
>   - Focus falls to the page if the divider is focused when its session ends, or if "Fly in" is swapped out by the clock. Storm and quake cards keep a named region around one paragraph. The privacy line sits inside the picture region on the event card but outside it on the point card.
>   - The volcano/ice view is set in an effect (one render with the previous view), because deep links do not pass through `openEvent`.
>   - EventPicture is not memoised, so a little string work reruns each clock tick.
>   - The drawn severity (bilinear at the tile's level) and the counted one (nearest at 40 m) can differ at class edges.
>   - `useScene` is about 60 lines; `usePair` has no hook test (the Playwright fire test covers it end to end).
> - Live run (De Soto NF, Mississippi, South Tank Trail fire): 23 Oct / 12 Nov pair, both 100 % clear; 21 km² burned (16 low, 3.2 mod-low, 1.1 mod-high, 0.3 high); 8.8 MB desktop, 5.2 MB phone.

**Goal.** The event card offers "See it at 10 m".
- **Fire:** two scenes of the same tile, before and after the first report. A split slider on the globe shows before on the left and after on the right. A third view, burn severity (dNBR), comes with the burned area in each Key & Benson class.
- **Volcano:** the newest clear scene in infrared.
- **Ice:** true colour. It often abstains, because Sentinel-2 does not image the open ocean.
- **Storm:** abstains, because optical sees only cloud tops.
- **Quake:** abstains and points to radar (the Lab's Fringe counter).

**Scene choice, in `sentinel2/pair.ts` (pure):**
- "After" is the newest clear scene taken at or after the first report.
- "Before" is the newest clear scene taken at least 2 days before the first report and within 60 days of it.
- Both come from the same `grid:code`, so their pixels line up and dNBR is computed on the source grid.
- `findScene` is generalised to `findScenes(region, windows)`: one STAC search over the union of the windows, then screening newest first within each window.

**Severity:**
- NBR = (B8A − B12) / (B8A + B12), and dNBR = NBR before − NBR after, at 20 m.
- Classes (Key & Benson 2006, ×1000), in USGS colours:

| dNBR ×1000 | Class |
|---|---|
| < −250 | Enhanced regrowth, high |
| −250 to −101 | Enhanced regrowth, low |
| −100 to 99 | Unburned |
| 100 to 269 | Low |
| 270 to 439 | Moderate-low |
| 440 to 659 | Moderate-high |
| ≥ 660 | High |

- Pixels are masked where either scene has no evidence.
- The job carries rasters from both scenes (`nir08` and `swir22` for each, plus each SCL).
- The area per class is counted over the whole box at the 40 m overview: about 1.5 MB, done once, and labelled "measured on 40 m averages".

**The split:**
- Two layers: before on `SplitDirection.LEFT` and after on `RIGHT`. Each layer can be true colour or infrared, and the third view is dNBR alone.
- `scene.splitPosition` is driven by a handle on the globe. Only the handle takes input, and it is a real `<input type="range">` styled as the divider, so it works from the keyboard.
- `splitPosition` is reset when the session ends.
- Dates are labelled at the top of each side.

**UI:**
- EventCard gets a section "Before and after at 10 m" that asks for consent the same way. Only the box around the event's last report is sent; it is a public point.
- The section shows the two dates, the days between them, each side's clear share, and the view switch (Split · Severity).
- How sure lists the limits:
  - the thresholds come from Landsat in US forests;
  - the season between the two dates confounds the result;
  - smoke and saturated flames get masked;
  - the event's reported area is not what was measured.
- `useScene` is generalised to `useSceneSession(target)`, where the target is a point or an event, with one or two scenes per session.

**Tests:**
- vitest: window choice for each kind, same-grid pairing, dNBR classes at the thresholds, area counting, and masking from either scene.
- e2e, with a fixture fire whose before and after differ in one planted burnt square:
  - left of the split is before and right is after;
  - the arrow keys move the split;
  - severity paints the square "high";
  - the area line matches the planted square ±1 class step;
  - the storm card abstains;
  - nothing is sent before the press.

## Phase 4: across tile seams, the date line, and a wider view

> **Built 2026-11-16.**
> - Departures from the text below:
>   - Joined tiles are drawn as one Cesium layer per tile (stacked, the tile covering most on top), not merged per pixel in the renderer. True colour is already see-through at nodata, and `bleedEdges` gives each see-through edge pixel its neighbour's colour, so linear filtering fades the edge instead of darkening it.
>   - The antimeridian box keeps continuous longitudes (east may pass 180°) and is split only for the STAC bbox (two searches merged by id) and the Cesium rectangles (one provider per part over one SceneTiles).
>   - The wider view asks for a page of 72 scenes. Days on which no pass covers half the box (the edge of a neighbouring orbit's swath) don't count toward the six screened days; at most 12 days are looked at.
>   - Wide is per place and per consent: it resets when the place changes or on "Stop sending places", and the privacy line says "(60 km for this one, widened)".
>   - Caps against odd catalogue answers: 6 tiles joined, 12 masks per day, ESA-form datatake ids only, all mask levels checked.
> - Live runs:
>   - ESRIN 20 km: 31 Oct, 91 % clear, joined 2 tiles; 6.4 MB desktop, 1.8 MB phone.
>   - ESRIN 60 km: same pass, 81 % clear; 6.1 MB, 67 requests.
>   - Tamanrasset: 4.2 MB at 20 km, 7.3 MB at 60 km.
>   - Taveuni: both sides searched, no clear day in 90 days (31 listed, 12 read).
>   - Chukotka (66° N, 179.99° E): 1 Nov, 86 % clear, across 180°; 6.5 MB.
> - Written down, not fixed:
>   - Per-tile Level-2A haze differences show as a straight line where joined tiles meet (ESRIN: blue 40 vs 70). Left as ESA made it; How sure says so.
>   - A faint 4 % blue step along 180° in the Chukotka shot is the swath paint's texture edge (it vanishes when the strip fades), not the picture.
>   - Widening (and going back) drops the current layers and re-reads, charged to the visit allowance. The globe is blank during the 400 ms start pause.
>   - No wide offer from a 20 km "none" result: the wider box must be 80 % clear over nine times the ground.
>   - Wide is keyed by the 20 km box, so it stays centred on the first click within that box.
>   - `skipped` can double-count an unusable scene listed on both sides of 180°.
>   - Aborted reads are not charged to the visit allowance.
>   - Nothing checks that a scene's footprint meets the box beyond its own mask's coverage.
>   - GlobeView is one 440-line component.

- **Joined passes.** Scenes from one datatake (`s2:datatake_id`, same day) are combined. `screen` returns its per-sample classes. A day is judged on the union: a point counts as covered if any scene has data there, and the first scene with data decides whether it is clear.
- **Rendering joined passes.** The job's rasters become one set per scene, each scene with its own zone and control grid. The renderer takes the first scene with data at each pixel. ESRIN (T33TTG plus T32TQM, two UTM zones) is the test case.
- **Antimeridian.**
  - A box crossing ±180° becomes two rectangles and two layers sharing one SceneTiles. Each rectangle gets its own STAC search, and results are merged by id.
  - UTM already normalises Δλ.
  - The "clamped" note goes away.
- **Wider view.** "Wider view (60 km)" on the card sends a 60 km box. Overview choice keeps the bytes tied to the screen's pixels, and the fly-in height fits the box.
- **Tests:** a two-zone fixture where the seam pixels land on both sides with no gap; Taveuni (180°) unit cases checked against pyproj; and the wider box's bytes staying within the budget.

## Phase 5: measure, then decide on a GPU renderer

> **Built 2026-11-16.**
> - **Ledger.** `reports/s2_render.json`, written by `web/scripts/ledger/s2-ledger.mjs` (`make s2-ledger`, NETWORK) on the real archive, for ESRIN (three views), Tamanrasset, ESRIN wide and the South Tank Trail fire (split, severity).
>   - Phone = 390 × 844 with touch, every thread of the page slowed ×4 by `duty.mjs` (SIGSTOP/SIGCONT on Chrome's renderers). Chrome's `Emulation.setCPUThrottlingRate` cannot slow workers ("Operation is only supported for pages, not workers").
>   - The throttle is calibrated in the ledger: mean ×4.1–4.6, but p95 about ×6 on 5 ms tasks, so the phone tail is pessimistic.
> - **Route by block.** Each file tile has one owner worker (hash of its name) that inflates it once, keeps it, and cuts windows. Any worker lays the pieces into one dense patch per file and draws.
>   - New files `patch.ts` and `runner.ts` (`JobRunner`, with `RenderPool` and `LocalRunner` for the tests). Probes are 1×1 cuts.
>   - Inflation is deduplicated in flight and capped at 2 at a time per worker. That closes the Phase 3 "decode with limited concurrency" item.
>   - Before: 2.3–3.9 inflations per file tile. Now: 1.0.
> - **Faster CPU draw.** Patches instead of a per-pixel tile lookup, the control grid interpolated per row (`GridRows`), and bilinear with one bounds check.
>   - Desktop draw p50/p95, baseline → final at ESRIN: true colour 6.4/10.3 → 3.9/9.5; vegetation 10.9/32 → 5.6/11.2; infrared 19.4/52 → 7.7/12.3.
>   - Inflate p95: 46–141 → 8–11.5 ms. Two final runs agree; severity's p95 over 18 tiles is one tile (20 and 54 ms).
> - **Fringe.**
>   - Real TCI files have no fringe: no partial-band pixels, no zeros in open water, and edge pixels as bright as those 6 px in, at every overview (T32TQL/T33TTF, 13 Nov).
>   - The fringe was Cesium's mipmaps (imagery textures get `LINEAR_MIPMAP_LINEAR`). `padEdges` gives every see-through pixel the nearest drawn colour.
>   - True colour treats any band at 0 as no data (ESA: TCI is 1–255, 0 reserved for No Data).
> - **Gate: GPU not shipped.** First condition met in every view. Prototype `scripts/ledger/gpu-bench.*` (WebGL2 in a worker; CPU and GPU agree within ±1 on 3.9 M px per view). p95, CPU vs GPU:
>   - True colour: 3.9 vs 3.3 ms desktop, 17.1 vs 15.7 ms phone. Not halved.
>   - Infrared: 7.6 vs 3.8 ms desktop, 33.2 vs 15.7 ms phone. Halved narrowly, on a GPU the emulation leaves at desktop speed.
>   - A tile's draw is about 1 % of the time to a picture, so a visitor would not see it, and a second renderer brings its own failures. Reasons in SOURCES.md and the ledger.
> - **Reviews.**
>   - Fixed: a window ceiling (a sparse tile table could ask an 800 MB patch); the probe's inflate check; cache ids carry the tile layout; pool bookkeeping when `postMessage` throws; band 0 tested directly in true colour; the meter's tally no longer copies the timings; `duty.mjs` takes only pids > 1 and resumes on any exit; `make help` lists targets with digits.
>   - Added tests: real in-process workers (structured clone with transfer) through the pool, a probe through the pool.
> - **Written down, not fixed:**
>   - The only long tasks after the press are Cesium compiling the globe shader when the picture's layers are added (0–2 of 50–150 ms desktop, up to 0.9 s phone).
>   - One stuck owner worker now holds up most tiles, with no per-job timeout. The hash spreads owners unevenly while the cache is split evenly. Probes queue behind inflations.
>   - Patches are Uint16 even for the 8-bit picture (about 1 MB per tile).
>   - `renderTile` with decoded blocks is kept for the tests, and `Sampler` for scene screening.
>   - The fire case depends on EONET_25827 staying in the feed (it skips with a note otherwise). The phone's fire view drew only 2 tiles.
> - **Text.** The card's How it works says each piece is inflated once and that no-data is see-through, never black. SOURCES.md has the method, the numbers and the decision.

- **Ledger.** `reports/s2_render.json` gets draw and inflate p50/p95, bytes per case, and frame time while tiles load. It is filled from the live script in real Chrome on the desktop and a 390 px phone emulation with CPU throttling ×4.
- **Gate.** Ship a WebGL2 renderer in the worker (OffscreenCanvas) only if phone p95 draw time is over 15 ms and the GPU halves it. If it ships, a Playwright test checks that CPU and GPU agree within ±1 per channel, and the card says which renderer ran. Otherwise, write down why not.
- **Low items left from the Phase 1 review:**
  - Route by block, not by Cesium tile, so a file tile is inflated by one worker only.
  - Close the true-colour fringe at nodata edges.

## After phase 5: known issues fixed, site made ready to publish

> **Done 2026-11-16** ("fix the known issues and prepare the web"). Not deployed, pushed or committed.
> - **Shader compiles.** The ground under the picture is cleared with uniforms (`globe.lightingFadeOut/InDistance`, `fog.visualDensityScalar`), not `showGroundAtmosphere`/`fog.enabled`, which are shader defines. Laying ESRIN's true colour links 7 globe programs before and 3 after; the 3 left are Cesium's own variants for a new imagery layer. A/B pixel comparison shows the same picture. The save and restore is reference-counted per viewer, so a point's picture and a fire's can overlap.
> - **Stuck worker.** `RenderPool` replaces a worker after 20 s of silence with jobs waiting (the timer is not reset by new sends, only by answers, and a timer that fires late after a frozen page gets a fresh allowance). It does this at most 3 times, then says the workers keep stopping. Jobs lost with a worker are tried once more (`WorkerLost`, `onceMore`). A worker that cannot be started again ends the pool at once.
> - **Small-n p95.** The ledger runs `--repeat 3` (the Makefile target too), pools each view's tiles across runs, gives p95 only from 21 tiles, chooses the fire once before any device, and rejects a bad `--repeat`.
> - **The rest of the Phase 5 list.** New file tiles go to the worker owning the fewest inflated bytes. The value under the cursor jumps the inflate queue, including a tile already waiting. 8-bit files get Uint8 patches, and a no-data value a patch cannot hold is refused. `renderTile` and its helpers moved to the tests, and `Sampler` to `sampler.ts`. The fire case falls back to the newest open EONET wildfire with a pair.
> - **Site.**
>   - `.gitignore` no longer drops `web/public/data`, the e2e `.tif` fixtures or `web/src/build` (renamed `src/publish`). `.impeccable/review` and `questions` are ignored; `design.json` is kept.
>   - A clean copy of the would-be first commit typechecks, passes 460 unit tests, 46 Playwright tests and 198 Python tests, and builds as the Pages workflow does.
>   - OG and Twitter tags (absolute when the Pages address is known from `GITHUB_REPOSITORY`; `EOATLAS_SITE_URL`/`EOATLAS_REPO_URL` must be https), `og.png` and `apple-touch-icon.png` (`scripts/brand-images.mjs`), a branded `404.html` with its own CSP that links rather than redirects, and `robots.txt`.
>   - About lists every source with its licence (the Copernicus credit, EONET's terms, USGS public domain, the Terrain Tiles notices) and the code's MIT licence. Its privacy section names who sees what: GitHub, the tile hosts, the relief tile around a clicked point, the picture's box, and the API only when one is configured. The point card says the same for its own point.
>   - `elements.yml` is two jobs: a read-only *refresh* that runs the project, and a *publish* that installs nothing, checks the file, commits it and dispatches `pages.yml` (a push with the job's token starts no workflow). README §0 has the publishing steps.
> - **Live ledger** (`--repeat 3`, 21 cases, no page errors; EONET_25827 still open):
>   - Long tasks over all views, comparing the fresh-browser run 1 with the single run before: desktop 326 → 123 ms, slowed phone 2.28 → 1.50 s. Burn severity's long tasks went from 127/102 ms to 0.
>   - Pooled p95 draw per tile: desktop true colour 8.2 ms, vegetation 10.7, infrared 9.8, severity 17.1 (54 tiles); phone 49–64 ms.
>   - The gate's decision is unchanged.
>   - The phone's fire views still draw 2 tiles a run.
> - **Reviews.** Code, security and React reviews. Every finding was fixed except two LOWs that don't apply: a shared link's latitude is already checked to be finite (`selection.ts`), and no caller holds the ground clear on a destroyed globe.

## Every phase ends with

- `make check` and the full Playwright suite green;
- 1440×900 and 390×844 screenshots, looked at;
- code, React and security reviews, with every finding fixed or written down;
- a live run on the real archive: Rome for phase 2, a current EONET fire for phase 3, ESRIN and Taveuni for phase 4;
- an updated SOURCES.md and How sure.
