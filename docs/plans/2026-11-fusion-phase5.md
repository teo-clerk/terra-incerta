# Phase 5 of the fusion: weather in motion

The planning pass for phase 5 of `docs/plans/2026-11-fusion.md`, written 2026-11-22 after phase 4 was verified and the
tablet layout gap it found was fixed (`4027b7b`, `d1a46b9`).

**How this phase starts.** As with phases 2 to 4, this pass is committed first and the work goes ahead on `fusion` with conservative defaults, listed under "Default choices". Phases 2, 3 and 4 are built and verified; moving `main`, publishing and the public repository stay separate decisions.

## What a visitor gains

- **Clouds every ten minutes.** The cloud tops of the whole Americas, the Pacific, East Asia and Australia, as the
  geostationary satellites see them in thermal infrared (GOES-East, GOES-West, Himawari), stepping with the clock in
  ten-minute frames. The key reads the cloud-top temperature: the coldest, highest tops are the storms. Behind a
  control that names its host, Meteosat adds Europe, Africa and the Indian Ocean.
- **Rain every half hour.** NASA's half-hourly rain and snow (IMERG) beside today's day average, stepping with the
  clock. It arrives about six and a half hours late, and the plate says so.
- **Wind in motion.** The wind 10 m above the ground as moving particles, from NOAA's global forecast. The plate
  gives the forecast's issue and valid times, and the value under the cursor (speed and where it blows from). With
  reduced motion, still streamlines.
- **What is watching this place?** The point card's section gains the geostationary satellites that see the place,
  and how slanted their view is there.

## Gates, checked before building

| Gate | Result (2026-11-22, generic User-Agent, no key, no personal detail in any request) |
|---|---|
| NASA infrared in ten-minute steps (no new host) | GIBS lists `GOES-East_ABI_Band13_Clean_Infrared`, `GOES-West_…` and `Himawari_AHI_Band13_Clean_Infrared`, `PT10M`, in web mercator to level 6. Frames back to early September (GOES) and mid-October (Himawari); GIBS lists only the last 100 ranges, so the start is longer ago. The newest frame was 13:00 UTC at 14:00 UTC. Gaps: GOES-East misses a frame around 19:30 most days, Himawari one frame twice a day (about 02:40 and 14:40). |
| What GIBS answers for a missing frame | A gap or a time after the newest frame: **404**. A time between steps (13:05): the frame before it (13:00, same bytes). |
| Half-hourly rain (no new host) | `IMERG_Precipitation_Rate_30min`, `PT30M`, level 6, continuous since 11 Feb 2026; newest frame 07:30 UTC at 14:00 UTC (about 6.5 h late). |
| Meteosat (new host) | EUMETSAT's view service, `view.eumetsat.int/geoserver/ows` (WMS 1.3.0). `mtg_fd:ir105_hrfi` (MTG-I, FCI 10.5 µm, 0°, `PT10M`, newest 13:40 at 14:00) and `msg_iodc:ir108` (SEVIRI 10.8 µm, Indian Ocean 45.5° E, `PT15M`). GetMap tiles in EPSG:3857 answer with `access-control-allow-origin: *`. Ten tiles took 0.43–4.4 s (median about 0.55 s). A time between steps gives the frame before it; a time after the newest gives a 200 with an XML exception. |
| Meteosat terms | EUMETSAT Data Policy (posted January 2026; its text says "Last amended on 25 November 2025", read again at stage 4), read: "All SEVIRI, FCI, IRS and LI Advanced Image Products" are Core, "Free and Unrestricted basis under a CC-BY-4.0 licence" (Article 5.1); an Advanced Image Product includes "visualisations of individual channels (e.g. used in Web Map Services)". Credit (Article 6.3): "EUMETSAT [Meteosat/Metop] [data/product] [Year]". No terms specific to the view service were found; EUMETSAT's user guide says the WMS can be used to integrate EUMETView into other applications. Read again before stage 4. |
| Do the renderings make one picture? | **No.** GIBS draws Band 13 in an enhanced colour table (grey for warm ground, colours for cold tops); EUMETView's default is plain grey (white cold, black warm). So each satellite is its own layer with its own key, under one switch; no seamless ring is claimed. MTG-I also offers `style_01` and `style_02` (stage 4 reads their legends). |
| Wind: source and terms | NOAA GFS on the AWS open data bucket `noaa-gfs-bdp-pds` (four cycles a day). Registry page, read: "NOAA data disseminated through NODD are open to the public and can be used as desired"; attribution requested; "If you modify NOAA data, you may not state or imply that it is original, unaltered NOAA data." The file is modified (rounded), so it says "contains modified NOAA GFS data". |
| Wind: getting it | The cycle's `.idx` inventory gives each message's byte offset. The 1° file's `UGRD` and `VGRD` at "10 m above ground" are two range requests of about 78 kB each. The newest complete cycle at 14:00 UTC was 06Z. |
| Wind: the decoder (a new dependency?) | The messages are GRIB2, grid template 3.0 (360 × 181, 90° N to 90° S, 0° to 359° E, 1°), packing template **5.3** (complex packing, spatial differencing of order 2, about 2,100 groups, 13 bits, decimal scale 2), no bitmap. A small decoder of our own for exactly that is planned instead of ecCodes, a native library parsing outside bytes. ecCodes 2.50 (the `eccodes` wheel, in a scratch environment only, never a project dependency) decoded the two messages as the reference: u −19.86 to 24.65 m/s, v −21.62 to 20.74 m/s. |
| RainViewer (radar) | Its page, read: "This API is available for personal and educational use only", attribution mandatory, the past 2 hours. Since 1 January 2026 the free tier lost forecast frames, satellite and all colour schemes but one, with a zoom cap (10 by RainViewer's FAQ, 7 by a third party). Others report it may end. **Left out of this phase** (see "Default choices"). |
| Landing weight | `layers.json` is data, so new registry rows cost the landing script nothing. The sub-daily rule lives in landing code (`layers/days.ts`, `globe/useImagery.ts`): about 1–2 kB against the 10.8 kB left under the 4,350 kB budget. Everything else is a lazy chunk. If the rule measures over, the budget rises as a stated departure. |

## Departures from the roadmap

- **No seamless cloud ring.** The roadmap said "clouds"; the sources draw differently, so the switch shows each
  satellite's own picture with its own key, and says which satellite drew which part.
- **Meteosat comes from EUMETSAT's view service**, as planned, but as tiles of its WMS rather than a feed: the data
  policy allows display, and the browser fetches it only behind its own control.
- **No RainViewer radar**, for the reasons in the gates.
- **The wind is a forecast**, not an analysis: five steps three hours apart, from the newest complete cycle (seven, to `f018`, after stage 2's amendment). The
  roadmap's "four times a day" job becomes the existing three-hourly feeds run (a cycle appears every six hours).

## How it is built

### One rule for frames in time

Every sub-daily layer (`temporal: subdaily` in `configs/layers.yaml`, with `step_minutes`, `lag_minutes` and a
`{time}` token) shows **the newest frame at or before the clock**, never one after it, and never one newer than
`now − lag`. Frames are whole steps from midnight UTC.

- **Missing frames.** A frame that does not load (GIBS answers 404; EUMETView an XML exception, which fails as an
  image) is a missing frame. The layer then keeps the last frame that did load, and its plate says so ("no frame at
  19:30; showing 19:20"). There is no list of frames to fetch: the 5.8 MB capabilities file never reaches the page.
- **Hold until loaded.** A new frame is laid over the old one and replaces it only once its tiles have loaded, the
  way imagery swaps today (`globe/swap.ts`). While the clock plays faster than frames load, the picture lags behind
  the clock and says which frame it is.
- **Too old.** Beyond a set age a frame is not shown. The limit is 3 h for infrared and 12 h for rain; past it, the
  plate says the newest frame is too old for the clock's time. The committed sample files go stale within hours, so
  this path must draw offline too.
- **Plates.** "Frame of 13:00 UTC, 1 h before the clock" in Now showing and in each key.

### Wind

- **File.** `wind.json` (envelope `wind`, version 1). The grid header is `{nx: 360, ny: 181, lo1: 0, la1: 90, dx: 1,
  dy: 1}`, plus `issued` (the cycle) and `steps: [{valid, u: int[], v: int[]}]`: five steps (`f000` to `f012`),
  values in decimetres a second. That is about 2.5 MB raw and about 0.7 MB over the wire. The job and the page both
  refuse over 4 MB (5 MB and seven steps after stage 2's amendment), a grid that is not 360 × 181, or a step whose valid time is not three hours after the last.
- **Time.** The page blends the two steps around the clock's time linearly. Before `issued` and after `f012`
  nothing is drawn, and the plate says when the wind is shown from and to.
- **Ported.** `sampleWind`, `advectParticle` and `windSpeed` from `src/layers/wind/model.js`, and the streamline
  tracing from `src/layers/wind/streamlines.js`, with their tests rewritten for vitest. The drawing is new: GEV's
  `rendering.js` (820 lines) and GPU path stay behind.
- **Drawn.** Particles on a canvas over the globe, positions advected in degrees and projected each frame with fading
  trails, cleared when the camera moves. The globe's render governor holds frames only while the wind is on and the
  page is visible. Reduced motion draws still streamlines once. The particle count scales with the canvas area and
  is capped. If the frame gate fails, the still streamlines become the only form and the plate says the wind is
  drawn still.

### Stage 0: rules (nothing visible changes)

- Tests first, then:
  - `layers/frames.ts`: the frame at or before a time, given step, lag and age limit; the missing frames remembered
    per layer; the plate's words.
  - `wind/model.ts` and `wind/streamlines.ts` (ported, with headers and ledger rows); blending between steps.
  - `src/eoatlas/feeds/grib2.py`: a decoder that reads only grid 3.0 and packing 5.3 with spatial differencing of
    order 1 or 2, and refuses anything else (another template, a bitmap, more than 65,160 points, groups that
    overrun the section, a total length that disagrees with the file).
- Fixtures: the two 06Z `f000` messages, and at least two more (another cycle, and a forecast hour), each about
  78 kB, committed under `tests/fixtures/gfs/`. Each decodes to ecCodes' values within half the packing's precision
  (0.005 m/s), checked through pinned sums, extremes and sampled points written down once from ecCodes in the
  scratch environment.

> **Built 2026-11-22.**
> - `src/eoatlas/feeds/grib2.py` reads exactly the planned form and refuses the rest. Of its 41 tests, 30 change one
>   field to something it was not written for. Every value of six real messages (three cycles and forecast hours,
>   u and v) matches ecCodes' arrays to 4 × 10⁻¹⁵, at about 10 ms a message. The table of refusals found one guard
>   missing (a grid not defined in the message), now added. Coverage 98 %; the lines left are guards that only an
>   inconsistent section layout reaches.
> - The Python review (no spec error found; it fuzzed 910 headers) found escapes that raised something other than
>   `Grib2Error`: short sections 1 and 6, a one-point grid of order 2, and silent int64 overflow in the running sums.
>   It also found no byte cap inside the reader and an unchecked last point. All are fixed: section lengths and
>   order, `points > order`, sums checked in float64 before int64, a 512 kB cap, the last point against the steps,
>   no bytes left over, and |value| ≤ 150 m/s. New tests use a test-only encoder (`tests/grib2_encoder.py`) for
>   forms GFS never writes (order 1, flat groups, both scales), and a fuzz pass over a small message: every header
>   byte, every data bit, every cut. 58 tests, 99 %.
> - `web/src/layers/frames.ts` (the frame rule and its words), and `web/src/wind/model.ts` and `streamlines.ts`
>   (ported, with the blend between steps and the words new), with ledger rows.

### Stage 1: NASA's clouds every ten minutes, and half-hourly rain

- `registry.py` and `lib/data.ts` accept `temporal: subdaily`, with `step_minutes` of 10, 15 or 30, `lag_minutes`,
  and a `{time}` token in the url (and refuse one without the other).
- Four rows: `goes_east_infrared`, `goes_west_infrared` and `himawari_infrared` (one group, switched together as
  "Clouds every 10 minutes"), and `rain_rate_30min`. Each has its GIBS attribution, its caveat ("cloud-top
  temperature, not clouds' thickness"; "a half-hour average, 10 km boxes, about 6.5 h late") and a key from its
  GIBS colormap, read in kelvin or mm/h by the same exact-palette code as the measured thermal look
  (`layers/value.ts`).
- `useImagery` steps sub-daily layers with the clock (frame rule, hold until loaded, missing frames).
- e2e: frames step with the clock; a 404 frame keeps the previous one and the plate names both; nothing after the
  clock is asked for; the landing still fetches none of these.

> **Built 2026-11-22.**
> - Departures:
>   - The three discs are one row through a new `part_of` field: a part is switched, faded, keyed and listed with
>     its whole, and must match its category, legend, frame rule, tile fetch and look (`registry.py`, `_check_part`).
>   - Each disc is clipped to a new `tiles.lon_band`, the longitudes where its satellite is the nearest (106° W,
>     50° E and 180°), through Cesium's `ImageryLayer` rectangle. The bands of one picture must not overlap. In the
>     first live look, before the bands, GOES-East's slanted edge lay over GOES-West's view as a visible seam; with
>     them the three discs met without one.
>   - A frame counts as missing only if its tiles fail (five errors) before any of them has arrived. A frame that
>     drew and then lost a few tiles keeps showing, flagged as failing. A missing mark expires after 10 minutes, so
>     a frame published late is tried again.
>   - The value under the cursor (key plate and point card) reads the disc drawn at the point, labelled with the
>     frame's time ("Under the cursor, 13:30 UTC, 22 Nov 2026 …").
>   - Lags: 60 min for the clouds (measured 35–60), 420 min for the rain (measured 6–6.5 h).
> - Reviews: TypeScript/React and Python, no CRITICAL.
>   - Fixed: the hover reading ignored the parts and wrote a frame's date as "NaN"; a shown frame's late stray
>     errors could mark it missing; missing frames were never retried; readings fell back to another disc's pixel;
>     a part's tile fetch, dates and zooms were not compared with its whole's; `lon_band` was accepted on sources
>     the globe cannot clip, and overlapping bands passed; the page's validator accepted a part of nothing; the e2e
>     tests could straddle a ten-minute boundary (they now start clear of it, and look over the Pacific so all three
>     discs are asked).
>   - Written down, not fixed: a jump back in time while a frame loads shows that frame until it has loaded, then
>     the right one (by design, so a clock playing fast moves the clouds as fast as they load). A layer coming out
>     of "no frame recent enough" shows an empty disc until its tiles arrive. Stage 4: Meteosat's renderings use
>     other colour tables, so it cannot be a `part_of` the clouds as `_check_part` stands (one legend per row). It
>     needs its own row and key, or a part with its own legend.
> - Checks: `make check` green (485 py, 813 vitest, bundle audit clean). Playwright: the frames spec 3/3 and the
>   landing budget pass. The full suite gave 104 passed and 2 failed (`watching.spec:21`, `sentinel2.spec:395`), and
>   both passed 2/2 when run alone: load flakes, like `uncertainty.spec:9` in phase 4.

### Stage 2: the wind job

- `eoatlas feeds wind` (`src/eoatlas/feeds/gfs.py`). It finds the newest cycle whose `f012` inventory exists (the
  current cycle first, then back six hours at a time, up to 24 h), parses the five `.idx` files, and makes ten range requests through
  `fetch_capped` (refusing a message over 512 kB). It decodes, checks, rounds and writes the envelope through
  `run_feed`, which keeps the last file on any failure.
- A committed sample (from the saved 06Z answers, never refetched), `make wind-feed`, and a `feeds.yml` step
  (`continue-on-error`, 6 min) on the three-hourly cron. `wind` is added to the publish check (its shape, the size
  cap) and to `pages.yml`'s whitelist.
- SOURCES.md and PORTING.md rows (the inventory and range idea is GEV's `server/providers/wind/gfs.js`; the decoder
  is ours).

> **Built 2026-11-22.**
> - `src/eoatlas/feeds/gfs.py` and `eoatlas feeds wind`, as planned. The inventory only locates: each message's own
>   header must say the cycle, step, component, height (10 m) and 1° grid its place in the file says, and its cycle
>   must be the one fetched. A range answer must be exactly the bytes asked. The run has one time budget (240 s)
>   under the step's six minutes. A 403 counts as a missing cycle, as a 404 does.
> - The sample (`web/public/data/feeds/wind.json`, 2.2 MB, 0.7 MB gzipped) is the 06Z cycle of 22 Nov, fetched once
>   into saved answers and built with `--saved` (not by a live run, which by then could have picked 12Z). Its f000
>   and f006 steps equal ecCodes' four arrays rounded to 0.1 m/s, value for value: the end-to-end check of row
>   order, units and rounding.
> - The workflow: a wind step (`continue-on-error`, 6 min) on every feeds run, `wind` in the restore loop, the
>   publish check (the grid, five steps three hours apart from `issued`, which equals `true_at`, 65,160 integers of
>   at most 1,500 dm/s in each of `u` and `v`, under 4 MB) and `pages.yml`'s whitelist. The publish check is all or
>   nothing for every feed, so `tests/test_publish_check.py` now runs the workflow's own script against the
>   committed samples.
> - Review (Python): no CRITICAL or HIGH. Fixed: 403 as missing, the run's budget, naive times refused, the cycle
>   fetched compared with the one decoded, the publish check's step times and keys, tests for each.
> - Checks: `make check` green; the wind tests at 97 %.
> - **Amended the same day: eighteen hours ahead, not twelve.** The inventories' `Last-Modified` puts a cycle's
>   completion 3 h 35 min to 3 h 48 min after it starts, and the job runs at :41 every third hour, so a run can just
>   miss a cycle. With twelve hours the file ran out about an hour before its replacement could arrive (more after a
>   late or skipped run) and the wind would be blank at "now". The job now asks for `f000` to `f018` (seven steps,
>   the newest cycle whose `f018` is out), the file is 3.1 MB (1.0 MB gzipped) and the cap is 5 MB for the job, the
>   publish check and the page. The publish check and the page accept two to seven steps three hours apart (seven at 3.4 bytes a value is
>   3.1 MB, so the 5 MB cap keeps a margin for a windy day). The
>   sample is rebuilt with the 06Z `f015` and `f018` added; its `f000` and `f006` still equal ecCodes'.

### Stage 3: the wind drawn

- A lazy `wind` family: a Layers switch "Wind at 10 m", the particle canvas, a plate with issue and valid times and
  the value under the cursor, and a span on the clock.
- Frame gate on the Arc GPU and under phone emulation, with vsync on (share of frames over 20 ms) and off (median
  and 95th percentile), at the particle cap. It must not miss more frames than the landing globe does today.
- e2e: the switch fetches `wind.json` and nothing at landing; the plate's times match the sample; reduced motion
  draws still lines and no frame is held; a time outside the steps says so.

> **Built 2026-11-22.**
> - **The family.** "Wind at 10 m" under "Weather in motion" in Layers (`wind/WindRow.tsx`, `useWind.ts`). The code
>   (`windFamily`, 13.5 kB) and `wind.json` are fetched the first time it is switched on; e2e checks that the landing
>   page fetches neither. The page refuses the file over 5 MB before parsing it (`loadFeedFile`'s new `maxBytes`),
>   checks it as the job does (1° grid, two to seven steps three hours apart from `issued`, integers within ±1,500
>   dm/s), and keeps only fields of m/s. A vitest reads the committed sample through the same checks, so the Python
>   writer and the page's reader cannot drift apart. Until the file is in, a small plate says it is loading or did
>   not load (the row that also says so goes when the drawer closes).
> - **Drawn.** A canvas over Cesium's, drawn after each of its frames (`windLayer.ts`). The two steps around the
>   clock are blended into one field per clock time (`field.ts`). Particles are a typed-array pool
>   (`particles.ts`): each keeps its last ten places as Earth-fixed points, one every 50 ms, projected each frame
>   with one matrix and an ellipsoid horizon test (`project.ts`). So the trails stay on the ground as the camera
>   moves, instead of being cleared as planned, and there is no fading by overdraw, so there are no ghost trails.
>   Inks: three speed bands, each fading back along the trail. The count follows the Earth's disc on screen, one per
>   250 px², capped at 3,000. With reduced motion: still streamlines (the ported `streamlines.ts`), baked again for a
>   new time, the end of a camera move, or a resize, and drawn again only when the view changes. The governor holds
>   frames only while particles move: the wind is on, the clock is inside the forecast, the page is seen, and motion
>   is allowed. The plate gives the forecast's issue time and the time shown, three inks, and the wind under the
>   cursor; outside the steps it says what the forecast covers, and the clock's popover says so too (its span).
> - **The frame gate** (Arc, ANGLE GL ES, the committed sample at the live time).
>   - **First build failed.** 1.25 CSS px lines at the globe's 1.5× density measured 33–50 ms frames with vsync on
>     (89–98 % over 20 ms).
>   - **Measured cause.** The particle maths is 0.5–0.7 ms a frame and the projection 0.3–0.4 ms. Lines wider than
>     one device pixel leave Skia's hairline path: 1.9 px lines halved the frame rate at 17,000 segments, and 1 px
>     lines held 60 fps.
>   - **Shipped.** 1 px lines on a canvas at CSS pixels, scaled up by the compositor.
>   - **Vsync on, turning, share of frames over 20 ms:** 0.0 % at 14,000 km and 0.0 % at 3,000 km (the cap,
>     17,800 segments), against 0.0 % and 0.9 % without the wind. **Passes.**
>   - **Phone** (390 × 844 at 3×, renderer slowed four times by `duty.mjs`, vsync on), median / p95: 16.4 / 19.0 ms
>     at 20,000 km and 16.7 / 30.3 ms at 3,000 km, against 16.5 / 18.5 and 16.4 / 30.5 without. **Passes.**
>   - **Uncapped** (vsync and frame limit off), median / p95: 2.2 / 38.9, 5.7 / 30.7 and 4.5 / 36.1 ms (whole disc,
>     cap, turning), against 0.7 / 2.1, 3.5 / 9.0 and 1.8 / 7.4 ms. The median rises 1.5–2.7 ms. The p95 rises
>     even with no strokes at all (36–74 ms in the tuning runs): it is the cost of presenting a second canvas at
>     unlimited rates, and it does not appear as missed frames with vsync on. Written down, not fixed. The way down
>     would be drawing the trails in Cesium's own WebGL.
> - **e2e** (`wind.spec.ts`, a file made for the test's own time with 10 m/s from the west everywhere):
>   - nothing is fetched at landing, and the switch fetches the file once;
>   - the plate's times match the file;
>   - trails are drawn, and none in the home view's corners (space);
>   - the wind's projection agrees with Cesium's `pageXYOf` within 1.5 px;
>   - a paused globe keeps drawing only while particles move;
>   - the cursor reads "36 km/h (19 kn) from the west";
>   - reduced motion draws still lines and the globe goes quiet;
>   - a failed file says so on the plate with the drawer closed, and Try again keeps focus, then hands it to the
>     switch;
>   - a day back: nothing drawn, the plate and the clock's popover say what the forecast covers.
> - **Found on the way.** The e2e helpers' problem list was never cleared between tests in a worker. A test that
>   fails a file on purpose (fires, launches, perimeters) left its errors for the next test. That, not load, was
>   `sentinel2:395`'s and `watching:21`'s "flake". `openGlobe` now clears it, and the whole suite passes (110).
> - **Reviews** (TypeScript, React; nothing critical; one high). Fixed:
>   - with the drawer closed, nothing said the file was loading or had failed (high): now a plate does;
>   - focus is kept on retry;
>   - the status is no longer read twice;
>   - the still lines are baked again after a resize;
>   - the page's cap is seven steps, with a margin under 5 MB, and the publish check matches;
>   - the cap holds for an answer without a body stream, and a cap that is not a size is refused;
>   - a stopped layer ignores later calls;
>   - no hold without a 2D context;
>   - a unit test of the layer's states against a fake viewer.
>   Written down:
>   - the wind's value needs a mouse (the row says so);
>   - `segments()` lets go of off-screen particles as it projects;
>   - small per-frame allocations remain.
> - **Landing budget.** The page's JavaScript is 4,454,326 bytes, 74 under its budget. Stage 4's Meteosat control
>   will not fit without a decision: a budget raise, or moving a row's long text into its lazy chunk.
> - Checks: `make check` green; vitest 861; wind logic files 87–96 % covered (the components through e2e).

### Stage 4: Meteosat behind a control

- Two rows from the view service, `meteosat_0_infrared` (MTG-I, 10 min) and `meteosat_iodc_infrared` (Indian Ocean,
  15 min), off by default. The first press names the host ("Ask EUMETSAT's view service for Meteosat's picture: your
  browser will contact view.eumetsat.int"), as the Sentinel-2 press does. A WMS tile provider in EPSG:3857 with the
  `TIME` parameter, through the same frame rule. Of the three styles, the one with a documented legend is chosen;
  failing that, grey, with a key saying brighter is colder.
- The CSP (`img-src` and `connect-src` gain `https://view.eumetsat.int`), About's privacy section, SOURCES.md and
  the landing hosts test change in this stage. The test asserts the host is contacted only after the press.

> **Built 2026-11-22.**
> - **Room first** (`5ffa634`). The landing page's script was 74 bytes under its budget. The Layers drawer's rows
>   (the registry's, the sky's, the wind's) became one lazy chunk (10.7 kB) fetched when Layers first opens; focus
>   stays on the tab meanwhile. The landing script fell from 4,454,326 to 4,445,383 bytes with the budget unchanged;
>   after this stage it is 4,446,238 (8,162 under).
> - **Two rows, as planned**, `meteosat_0_infrared` (Meteosat-12, `mtg_fd:ir105_hrfi`, 10 min) and
>   `meteosat_iodc_infrared` (Meteosat-9, `msg_iodc:ir108`, 15 min), WMS tiles in EPSG:3857 with `TIME`, through the
>   same frame rule (lags 35 and 40 min, measured 20–32). They are not discs of NASA's clouds: EUMETView draws in its
>   own tables, and one row has one legend. Like every overlay, each replaces the others while on (see "Default choices").
> - **Behind its switch.** A new registry field, `ask_first`, is never on by default, and a part must match its
>   whole. The row names the host before it is pressed ("Turning this on asks view.eumetsat.int for its pictures;
>   until then your browser does not contact it"), and the press allows the host for the visit (`layers/ask.ts`).
>   The gate sits where the tiles' provider is made, since `useImagery` makes every layer once at startup: until the
>   press, each tile request returns nothing (Cesium tries again later), so no path to the switch (a held layer, a
>   story) reaches the host first. The cursor's reading has the same check. A vitest proves the provider asks
>   nothing before the press.
> - **The style with a documented legend.** Meteosat-12's grey style. Its definition is linear (value 1 white, 255
>   black), and its legend puts −80 °C at white and 30 °C at black. Both colour styles' breakpoints (−73, −32,
>   −22 °C at values 17, 111, 135) fall on the same line. `eoatlas-legends` derives the key from the style
>   definition and refuses it if the style changes. The value under the cursor is read in whole degrees, because the
>   PNGs hold about every other grey. The ends are open ("≤ −80", "≥ 30"). Every opaque colour in a real tile's
>   palette is in the key; a pytest checks this against the saved tile. Meteosat-9 has only a default style with no
>   legend, so, as the plan said, it gets a key of typical greys ("brighter is colder") and no reading.
> - **Credit** "EUMETSAT Meteosat product {year}, from EUMETView (view.eumetsat.int)": the year of the frame shown,
>   and this year in About. Not "modified": the pictures are shown as drawn.
> - **Privacy.** The CSP's `img-src` and `connect-src` gain the origin; About's privacy section says when it is
>   asked; SOURCES.md has the terms, the scale and the service's behaviour. New `landing.spec` tests: an explicit list
>   of the hosts the landing page may contact (the site, EOX, Terrascope, OpenStreetMap, GIBS, Amazon's relief tiles,
>   EONET, USGS), which fails on any other; and the built CSP lets in every tile host in the registry.
> - **e2e** (`meteosat.spec.ts`, EUMETView answered with one grey; the real service is never contacted by the suite):
>   - both rows name the host;
>   - NASA's clouds over Europe ask EUMETView nothing;
>   - after the press, every request is a whole 10-minute step at least 35 min old, in the grey style, and NASA's
>     clouds are off;
>   - the credit carries the year;
>   - the key reads "≤ -80 … ≥ 30" and the cursor "-25 °C";
>   - the Indian Ocean row asks only 15-minute steps with its own style, shows typical greys and reads nothing.
> - **Found on the way.**
>   - EUMETView answers a missing frame with its nearest, adding a `Warning: 99` header a browser cannot read, so a
>     gap in its archive shows the nearest frame under the asked time. Written down.
>   - The policy's date was the posting folder's; its text says 25 November 2025. Fixed above.
> - **Live run** (16:50 UTC, the built site against the real service): 16–75 tiles a view, none failed, median
>   0.3–1.0 s; the cursor read −18 °C and −43 °C over Europe for the 16:10 frame. Screenshots at 1440 × 900 and
>   390 × 844. The Indian Ocean key's darkest swatch was invisible on the panel, so its
>   inks were lightened. After the CSP was scoped to `/geoserver/`: 52 tiles through it, no CSP violation, one HTTP
>   503 from the service; the cursor read −28 °C.
> - **Reviews** (TypeScript, Python, security). Nothing critical, and no way found to reach the host before the
>   press. Fixed:
>   - (high) a layer from a new host turned on by a hold or a story before the press stayed shown but silent, so
>     Cesium would retry its tiles every frame and other layers' swaps could wait on it. It now stays hidden until
>     the press (`applyLook`, with a vitest), and its row says it is asking only once it may;
>   - the CSP is scoped to `https://view.eumetsat.int/geoserver/`, and both CSP tests (pytest on `vite.config.ts`,
>     e2e on the built page) accept a path-scoped source;
>   - About says EUMETSAT sees the IP address, the browser, the area and the clock's time;
>   - the grey style is also refused if its map is stepped, its contrast stretched, or its two copies disagree, with
>     more refusal cases tested;
>   - a pytest ties the tiles' `STYLES=` to the style the key was derived from;
>   - `ask_first` is accepted only on tiles fetched from a host;
>   - a pytest requires every tile host to be one the site always uses, or its layer to ask first;
>   - the gate's tests get a fresh store each.
>
>   Written down:
>   - the allowed host is per host, so pressing one Meteosat row allows the other;
>   - the cursor's reading asks for one tile at the cursor (zoom 7, about 300 km across), as for every overlay;
>   - the legend's ends (−80, 30 °C) come from a picture, so a change to them alone would not be noticed;
>   - a frame layer made before its first frame carries the year 1970 in its credit until it swaps (it is hidden
>     until then).
> - Checks: `make check` green (541 py, 867 vitest, bundle audit clean); Playwright 114/114.

### Stage 5: spans, words and "What is watching this place?"

- Clock spans for the sub-daily layers (from their oldest useful frame to the newest) and the wind (`issued` to
  `f012`).
- `eyesOn(point)` for the geostationary satellites: for each one, whether it sees the place above 10° of elevation
  and at what view angle (pure geometry, tested). It joins the point card's section.
- About lists the new sources; SOURCES.md is complete.

> **Built 2026-11-22.**
> - **Spans.** The wind's (its cycle to f018) came with stage 3. The frame layers' spans are new: `frameSpan`, the
>   newest publishable frame plus its age limit, open backwards (an archive's start is not known). The clock's
>   popover names a frame layer that is on and has nothing at the clock's time, as it does for the families; e2e:
>   a day ahead with the clouds on, then back. `ruleOf` is now the one place a source's frame rule is read.
> - **`eyesOn` for the geostationary satellites** (`watching/geostationary.ts`): elevation, direction and angle off
>   the vertical for the five satellites the site draws, on a round Earth from the nominal longitudes in their rows
>   (a vitest reads `layers.json` to keep the two equal; GOES-East's row now states its 75.2° W). They are shown
>   highest first in "What is watching this place?" as soon as it opens, before the catalogue loads, with the row
>   that draws each. Below 10° (in the whole degrees the line prints) a satellite is called too slanted to use; far
>   north or south the card says none sees the place well. Rome checked by hand (Meteosat-12 40.0° up at 198.4°,
>   Meteosat-9 31.2° at 135.8°); e2e reads both lines.
> - **Review** (TypeScript). Fixed: a frame rule without a step made `frameSpan` throw while the globe drew (it now
>   has no span, as `frameAt` has no frame); a satellite at 9.5–10° read "10° up … too slanted" (now judged on the
>   printed degrees); straight under a satellite the line gave a direction (now "straight overhead"); "a few tenths
>   of a degree" claimed too much for a round Earth (now "about a degree"); "looking 50° from straight down" read as
>   the satellite's own angle (now "sees this place 50° off the vertical"); tests made exact (Sydney's azimuth, the
>   pole's empty list, the registry read from the test's own path). Written down: a frame layer's span ignores a
>   newest frame that failed to load (the note may then overstate its end by one step), and while the clock is
>   paused the spans are those of the last render (at most one step behind).
> - **About** names weather in motion and the watching section under "What is here today"; the new rows' credits
>   are listed with the other layers'; SOURCES.md has this stage's addendum.
> - Landing JavaScript 4,449,072 bytes (+2,834 for the watching words, which ride in the globe's chunk; 5,328 under).
> - Checks: `make check` green (541 py, 880 vitest, bundle audit clean); Playwright 114 of 115, the one failure the
>   phase 2 reduced-motion check reading a frame while the last tiles were uploaded; it now polls (a moving grain
>   still fails every read), and the looks spec passes 5/5.

### Verification

`make check`, the full Playwright suite, and screenshots at four sizes: clouds stepping, rain, wind (moving and
still), Meteosat after its press, and the point card's watching section. Code, React, Python and security reviews,
with the decoder reviewed as code that parses outside bytes. A live run: the wind job against the bucket, and the
cloud frames against GIBS and EUMETView at the time of the run.

> **Verified 2026-11-22.**
> - **Screenshots**, 24 with no page error, at 1440 × 900 (1.5×), 1232 × 640 (2×), 768 × 1024 (2×, touch) and
>   390 × 844 (3×):
>   - the clouds over the Pacific (GOES and Himawari, the 16:20 frame);
>   - rain over Asia (the 10:30 frame, 7 h back, as its lag says);
>   - the wind moving and still over the Atlantic, from the 12Z cycle fetched at 17:17 UTC;
>   - Meteosat after its press over Europe and Africa (the 16:50 frame, its key ≤ −80 to ≥ 30 °C);
>   - Rome's watching section.
>
>   On phones the invitation sits where the key plate would, as it has since phase 1.
> - **Live.** The wind job ran against NOAA's bucket at 17:17 UTC: the 12Z cycle, seven steps, 3.1 MB. It ran again
>   at 18:33 after the range checks below and wrote the same records. The cloud frames came from GIBS and EUMETView
>   in the screenshots, as in stage 4's runs.
> - **Reviews**, phase-wide:
>   - Security, with the decoder read as code that parses outside bytes: nothing critical or high. Every
>     header-driven size is bounded, no NaN reaches the file, and the inventory cannot steer a request elsewhere.
>   - React/TypeScript: one high.
>
>   Fixed:
>   - (high) A Layers drawer whose chunk failed to arrive took the whole globe page down. Only the route's boundary
>     caught it, and a lazy import keeps its failure. The drawer now has its own boundary that says so and offers to
>     reload the page: the browser does not ask again for a chunk that failed, and a deploy may have renamed it. e2e.
>   - A range answer must be a 206 whose Content-Range is the range asked for. A 200 of the right length, or bytes
>     from elsewhere, is refused unread. The GFS requests ask for uncompressed bytes, so the byte cap counts what
>     arrives. pytest.
>   - A frame layer that is off, or waiting for its host to be asked, is no longer stepped: each step made and
>     dropped an imagery layer and woke the globe. It steps when turned on.
>   - A frame that lost tiles while loading no longer clears the row's live "Tiles are failing" caveat when it
>     arrives, so the caveat does not flap with each frame.
>   - The still wind is re-baked once a quarter hour of forecast time, not at every clock sample (every half second
>     at 1×). vitest.
>   - The cursor's reading recomputes when a host is allowed; it had relied on the switch changing at the same time.
>   - The frame spans skip a layer that is waiting for its host.
>   - A row that a hold or a story turned on before its host was asked now asks it on the first press, instead of
>     turning off.
>   - The publish check refuses credits and terms the page would refuse (1 to 500 characters). pytest.
>
>   Written down, not fixed:
>   - The page's fallback for a response with no body reads it whole before checking the cap (browsers always give
>     a body).
>   - The decoder's grid check ignores the list octet and the Earth's shape; `check_field` re-checks the grid
>     against constants.
>   - The fuzz test uses a 5 × 4 grid, so the large-group paths are exercised only by the real messages (an estimated
>     1–2 s per message at worst).
>   - The wind canvas sits over the globe, so styled looks and the Sentinel-2 split do not touch it: its lines stay
>     white over both halves.
>   - Two live regions can say "Loading the wind forecast…" at once while the drawer is open.
>   - The publish check accepts a stale wind file restored from the feeds branch, by design; the page states its
>     age.
> - **A second review**, of the fixes above (code review; approve, two lows), and the advisor's read of them:
>   - Skipping layers that are off had frozen their rows: an off frame layer's row kept naming the frame it was made
>     with. Each entry now records the frame its imagery holds (`held`) apart from what its row says (`shown`). An
>     off layer's row follows the clock and nothing is made; turned on, it swaps to the frame its row named. e2e:
>     a day back with the clouds off, the row names that day's frame, and turning them on asks for that frame alone.
>   - The press on a row that something else turned on is now `press()` in `layers/ask.ts`, with vitest cases.
>   - Credits are counted as the page counts them, in UTF-16 units, both by the envelope writer and by the publish
>     check (an emoji is two). Every feed writes through `envelope()`, so a file the jobs make cannot trip the
>     check.
> - **Checks.** `make check` green (551 py, 885 vitest, bundle audit clean). Playwright: 116 of 117. The one failure
>   was the phase 1 framing test (`globe.spec:542`), which passed 3/3 alone and in both earlier full runs: a load
>   flake. Landing JavaScript 4,449,632 bytes (4,768 under).

## Default choices

- **No RainViewer radar.** Live radar would be 10 minutes old instead of 6.5 hours. But the free tier is for
  personal and educational use, keeps only 2 hours, has been cut back once this year and may end. It could still be
  added behind a control, as Meteosat does.
- **Meteosat is off until pressed**, because it is a new host. The NASA satellites need no press.
- **Each satellite keeps its own colours.** A single ring would need recolouring the pictures. For Meteosat-12 this
  is now measured, not guessed: its grey maps linearly to °C, so it could be redrawn in NASA's colour table and join
  NASA's clouds as a fourth disc. Meteosat-9's picture has no stated scale, so it could not. Built as two rows of
  their own (stage 4).
- **Meteosat replaces NASA's clouds while on.** Overlays are one at a time, so Europe and Africa (Meteosat) and the
  Americas and Asia (NASA) are not shown together, and neither are the two Meteosat rows.
- **The switch is the press.** The host is named beside a Meteosat switch before it is pressed, and turning it on
  allows that host for the rest of the visit (as the Sentinel-2 press does for the visit). There is no separate
  confirmation step.
- **Room for stage 4 came from a lazy Layers drawer, not a bigger budget.** The drawer's rows (10.7 kB) load when
  Layers first opens; the landing budget is unchanged, with 8 kB left for stage 5.
- **The wind reaches eighteen hours ahead, in a file of up to 5 MB** (stage 2 amended): with twelve hours, the clock's
  "now" could fall outside the file before the next cycle replaced it.
- **Wind at 1°, five steps of three hours.** Finer or longer means a larger file. 2° would cut it by four.
- **Infrared, not visible light.** Infrared works by night too and its key reads a temperature. GIBS also has
  daytime visible and GeoColor, but GeoColor keeps only the latest frames.
</content>
</invoke>
- **What stares at a place uses a round Earth, said to be right to about a degree.** An ellipsoid would be exact
  to a tenth, but no line in the card would change at the whole degrees it prints. A satellite under 10° is "too
  slanted to use"; the 10° is judged on the degrees the line prints, so the words and the number never disagree.
- **The still wind changes every quarter hour of forecast time,** not continuously. The steps are three hours
  apart, so a quarter hour moves the blend by a twelfth.
- **A Layers drawer that failed to load offers to reload the page, not to try again in place.** The browser keeps a
  chunk's failure, and a deploy may have renamed it, so a retry in place would fail the same way. Reloading loses
  the layers that are on; the place in the address is kept.
- **The geostationary list draws on the five satellites this site pictures,** not every weather satellite in orbit
  (Fengyun, GEO-KOMPSAT, Elektro, INSAT). Each line names the row that draws its pictures; one without a row could
  not.
