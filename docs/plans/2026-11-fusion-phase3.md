# Phase 3 of the fusion: a sky full of satellites

The planning pass for phase 3 of `docs/plans/2026-11-fusion.md`, written 2026-11-22 after phase 2 was verified.

**How this phase started.** As with phase 2, this pass is committed first and the work goes ahead on `fusion` with conservative defaults, listed under "Default choices". Phase 2 is built and verified; moving `main`, publishing and the public repository stay separate decisions.

## What a visitor gains

- **The catalogue.** About 1,340 satellites beyond the curated 19, in classes (crewed stations, navigation, weather,
  Earth observation, science, the geostationary belt, other bright objects), switched on from the Satellites tab.
  Starlink's 11,000 are a separate switch and a separate file, fetched only when asked for.
- **Honest positions.** A catalogue object's elements are never older than 14 days on screen, its dot fades as they
  age, and its card says its error is not measured. The curated 19 keep their measured error, now drawn as a band
  along the track as long as that error.
- **Orbits and stations.** The orbit ring of a selected satellite or of a class; the Space Station and Tiangong as
  3D models when the camera comes near.
- **What is watching this place?** A section of the point card: the observation satellites' next passes (today's
  list), how many Galileo satellites are above the place now, with a sky plot, and **Sky tonight**: the passes
  bright enough to see with the naked eye from there.
- **Ride an observation satellite.** Riding Sentinel-2 frames its swath from above, and offers the newest 10 m
  picture of the ground beneath behind the same consent press as today.

## Gates, checked before building

| Gate | Result |
|---|---|
| Catalogue size and age | One request per CelesTrak group on 2026-11-22 (allowed: once per two-hour update). `stations` 17, `visual` 157, `gps-ops` 32, `glo-ops` 27, `galileo` 32, `beidou` 37, `geo` 568, `resource` 167, `weather` 74, `planet` 136, `sar` 127, `science` 45: **1,340 unique objects**, 585 kB of JSON, median element age under a day, 3 older than 14 days. `starlink` 11,203 objects, 4.7 MB. **Passes**: the catalogue is a small columnar file; Starlink is its own, on request. |
| CelesTrak terms | No licence, a usage policy (SOURCES.md row 14): one download per update, no browser calls. The site already republishes the curated 19 this way, credited. The feed job keeps the per-URL two-hour rule and the same credit. **Passes**. |
| GitHub Pages limits | Read 2026-11-22 (docs.github.com, "GitHub Pages limits"): the soft limit of 10 builds an hour "does not apply if you build and publish your site with a custom GitHub Actions workflow" (this site's `pages.yml`); sites up to 1 GB; 100 GB a month bandwidth (soft); a deploy must finish in 10 minutes. **Passes** for an hourly feed deploy. |
| Frame time with the catalogue on | To measure in stage 2 on the GPU, at the default clock speed, at the clock's fastest speed and while scrubbing: with all classes on, the median may rise by at most 1 ms and p95 must stay under 16.7 ms at the 1.5× canvas; with Starlink on, p95 under 16.7 ms. "SGP4 every 30 s" is 30 s of the clock's time, which at 60× is half a second of wall time and at higher speeds every frame, so resampling has a per-frame budget and reckoning covers the rest. If Starlink fails, it stays out. |
| Landing page | The catalogue is a lazy chunk and its files are fetched only when a class is switched on: the landing page's bytes and requests stay as today (a Playwright check). |
| ISS model (stage 3) | Read 2026-11-22. The model is NASA/JSC IGOAL's "International Space Station (ISS) (D)" (science.nasa.gov/3d-resources/international-space-station-iss-d-igoal/), which gives no terms of its own and points to NASA's Images and Media Usage Guidelines: NASA material is "generally not subject to copyright in the United States"; "NASA content used in a factual manner that does not imply endorsement may be used without needing explicit permission"; "NASA should be acknowledged as the source"; clearance may be needed only for images with NASA logos "used as cover art or in promotional content". The insignia "are not in the public domain" and their use "is protected by law". **Passes** for a factual depiction of the station as flown (its NASA, ESA, JAXA and Nanoracks markings included), credited to NASA, with no endorsement implied; the model is never used in promotional material (the share image, og.png, must never show it). God's Eye View's 3 MB reduction (mirror corrected, textures 512 px WebP) is MIT. Tiangong is God's Eye View's own work (MIT, procedural textures). Draco and WebP: both files require `KHR_draco_mesh_compression` and `EXT_texture_webp`; the build serves `cesium/ThirdParty/draco_decoder.wasm`, and the CSP already allows `'wasm-unsafe-eval'`, `blob:` workers and images, and `connect-src 'self'`: to confirm by loading both in the built page before they are wired in. |
| Privacy | No new host: the feeds ride with the site, the models are served by it. |

## How it is built

New families get their own folders: `web/src/feeds/` (the feed envelope, its state and age), `web/src/catalogue/`
(classes, motion, drawing, the card), `web/src/uncertainty/` (one rule for how uncertainty is drawn), and
`src/eoatlas/feeds/` on the Python side.

### Stage 0: pure rules (nothing visible changes)

Tests first, then:

- `feeds/envelope.ts` and `src/eoatlas/feeds/envelope.py`: a feed file is `{feed, version, generated, true_at,
  source, licence, attribution, records}`. Both sides validate it; a schema test reads the committed samples.
- `feeds/state.ts`: a feed's state (live, stale, partial, unavailable) and its age sentence ("as of 14:15, 32
  minutes ago"), from its `true_at`, the time now and the feed's expected cadence.
- `catalogue/classes.ts`: an object's class from the groups it came in, strongest first (stations, navigation,
  weather, Earth observation, science, geostationary, other bright objects). No UCS database, no SATCAT: group
  membership only, so nothing beyond CelesTrak's GP data is republished.
- `catalogue/motion.ts`: ported from God's Eye View's `src/layers/satellites/motion.js` (one SGP4 sample with
  acceleration and jerk, reckoned to Earth-fixed between samples), with its tests rewritten for vitest and one
  more against TI's SGP4 fixture: over 30 s the reckoned point stays within 10 m of SGP4.
- `uncertainty/ink.ts`: one rule turning age and error into a fade and a length. A measured error draws a band
  that long; an unmeasured one fades with age and is not drawn past 14 days.

### Stage 1: the first feed and its pipeline

- **One CelesTrak fetcher, one cache.** `elements.py`'s fetcher gains the catalogue's groups; the curated elements
  and the catalogue are written from the same downloads (`resource` and `weather` serve both). Each URL is fetched at
  most once per two hours. On a runner the last fetch times come from the storage branch (`fetched.json`), since a
  fresh runner has no cache. A 403 keeps the last good file and is never retried in the same run, so the 50-error
  firewall limit is never approached.
- `eoatlas-feeds catalogue` classes and joins the groups and writes `catalogue.json` (columnar OMM: the fields SGP4
  needs, names, ids, classes) and `starlink.json`. `make feeds` runs it. The committed samples in
  `web/public/data/feeds/` are built from the thirteen downloads already made for this plan (no second fetch), so
  every check runs offline, and their age shows.
- `.github/workflows/feeds.yml` replaces `elements.yml`'s fetch. It runs every three hours for CelesTrak (phase 4's
  hourly feeds join it later), as two jobs in the same pattern: a read-only *fetch* that runs the project and
  uploads the files as an artifact (Starlink's file is over the 1 MB a job output may hold), and a *publish* that
  installs nothing, checks the envelopes, commits `elements.json` to `main` as today and the feeds to a storage
  branch `feeds`, then dispatches `pages.yml`. It cannot run until the repository is public, so it is checked by
  reading and by `make feeds`, not by a live run.
- `pages.yml` (and so every deploy, including the elements refresh) lays the storage branch's files over the built
  site's `data/feeds/`, keeping the samples where the branch has none yet.
- SOURCES.md row for the catalogue; About's sources list.

### Stage 2: the catalogue on the globe

- The Satellites tab gains "All satellites": one switch per class, Starlink last and apart, each with its count and
  its feed's age sentence. All are off at first.
- Drawn as one `PointPrimitiveCollection` per file, coloured by class in the globe's inks, faded by element age.
  Positions: an SGP4 sample per object every 30 s of the clock's time, within a per-frame budget, reckoned between
  (stage 0's module).
- Element age is measured against the clock's time, as the curated satellites' `gate(t, at)` is, not against the
  wall clock: scrubbing far from the elements' epochs hides objects, and the tab says how many and why. The e2e
  tests serve the feed with epochs set relative to the test's own time, so the samples' age never empties them.
- The render governor does not watch primitives: the catalogue wakes it when its file arrives, when a class is
  switched, and when a selection changes, and render e2e cases with the clock paused check each.
- Hit test: catalogue points are kept in a screen grid built once per drawn frame, so a pointer move no longer
  projects every satellite.
- A catalogue card: name, class, the groups it came from, period, height and inclination, its elements' age
  sentence, and "Its position error is not measured: the curated satellites' is." The 19 curated keep their own
  file, clock window and card; an object in both is drawn once, as curated.
- The frame gate, measured on the GPU and written down.

> **Stage 2 as built (2026-11-22).**
> - **What a visitor gets.** "All satellites" in the Satellites tab: seven class switches (crewed stations,
>   navigation, weather, Earth observation, science, the geostationary belt, other bright objects), each with its ink
>   and count, all off; the file's age and state said live; under a class switched on, how many of it the clock's time
>   hides and why. A click on a catalogue point opens its card (class, orbit kind, period, height range, tilt, NORAD
>   and COSPAR numbers; How it works; How sure with the elements' epoch against the clock, the groups, the file's age,
>   and "Its position error is not measured: the curated satellites' is."). `#/?object=N` links a card; the link
>   names the file, so a number never pulls in a file it is not in.
> - **Drawing.** One `PointPrimitiveCollection` per file (`catalogue/layer.ts`). Every drawn frame samples SGP4
>   round the ring of wanted objects within 3 ms shared by all files, again once a sample is 30 s of clock time old;
>   between, `motion.ts` reckons. Past 180 s an object is hidden until resampled. Both spans are measured over every
>   object in the committed feeds and held by `motion.test.ts`: the worst, a decaying rocket body at 16 revolutions a
>   day, is 43 m off at 30 s and 1.0 km at 180 s (5.4 km at 300 s). Samples live in one buffer and SGP4 is called
>   with minutes since epoch, so sampling allocates nothing of its own.
> - **The governor.** The layer wakes it when made, on a class switch and on a selection change, and holds it while
>   shown objects wait for a sample. e2e: with the clock paused, a file arriving 4 s after the click (past the
>   click's own wake) is drawn.
> - **Picking.** Not a screen grid: each layer answers `near(x, y, r)` with a cone test against the pointer's ray
>   first (a few multiplies per object), and projects only what passes; catalogue points never join the curated
>   markers' list or its O(n²) clustering, and the chooser offers at most ten.
> - **Lazy.** The catalogue's code is its own chunk (`loadCatalogue`, 6.7 kB), fetched with the file when a class is
>   first switched on or a link names an object; the switches and the card (a few kB) ride in the globe's chunk. e2e:
>   the landing page and the opened tab fetch neither.
> - **The frame gate** (Intel Arc, ANGLE GL ES 3.2, `frameStats` frame to frame, vsync and frame limit off, as phase
>   2). Median / p95 ms:
>
>   | | ×60, 1× | ×3600, 1× | ×60, 1.5× | ×3600, 1.5× |
>   |---|---|---|---|---|
>   | no catalogue | 0.50 / 1.8 | 0.50 / 2.3 | 0.60 / 4.1 | 0.60 / 4.1 |
>   | all classes (1,319) | 0.90 / 2.8 | 1.10 / 5.1 | 1.10 / 5.5 | 1.10 / 5.3 |
>   | all + Starlink (12,522) | 3.9 / 37.8 | 7.6 / 10.4 | 4.4 / 25.6 | 8.0 / 62.6 |
>
>   **The classes pass** (median +0.4 to +0.6 ms, p95 under 6 ms). Scrubbing (the clock moved 0.02 days every frame)
>   costs the page 51–54 ms at p95 with no catalogue at all (each jump re-renders the page and moves the daily
>   layers' day), so only the median applies there: +0.8 ms at 1×, +1.0 at 1.5×. **Starlink fails**, and at normal
>   frame pacing (vsync on, 1.5×) it misses one 60 Hz frame in ten (10.8 % over 20 ms at ×60, 10.6 % at ×3600,
>   against 1.2–2.5 % without and 1.7–3.0 % with the classes); the layer's own work stays under 6 ms a frame, so the
>   cost is 12,500 positions rewritten and uploaded each frame. As the plan says, **it stays out**: no switch, a
>   sentence in the tab, and `#/?starlink=` links open nothing. Its group is no longer asked of CelesTrak and its file is
>   not published (`catalogue.PUBLISHED`; `build()` can still make it); the 2026-11-22 sample is a test fixture
>   (`web/src/catalogue/fixtures/starlink.json`) for the motion and decode tests. The way back in is reckoning in a
>   vertex shader from samples uploaded once, so a frame's cost no longer grows with the count.
> - **Measured again after the review fixes** (d71ba0f plus the integer fade step; all seven classes at once, 1,319
>   drawn, 1.5×, uncapped; median / p95 ms). The fixes made the ages judged every frame the clock moves; a faded ink
>   compared as a float never equalled its step and recoloured every faded point each frame, so steps are now compared
>   as integers and an e2e counts the recolours (under 20 in two seconds of a running clock).
>
>   | | ×60 | ×3600 |
>   |---|---|---|
>   | no catalogue | 0.6 / 5.4 | 0.6 / 2.5 |
>   | all classes, elements 2 h old | 1.4 / 7.2 | 1.2 / 5.1 |
>   | all classes, clock 5 days on (every point faded) | 1.3 / 8.5 | 1.3 / 6.1 |
>
>   The layer's own work peaked at 3.2 ms in a frame. **A phone**: 390 × 844 at 3× on the Arc, every renderer thread
>   slowed four times by `scripts/ledger/duty.mjs` (as the Sentinel-2 ledger), vsync on, all classes: median 16.4 /
>   p95 30.4 ms at ×3600 and 16.3 / 30.8 at ×60, against 16.5 / 29.1 and 16.4 / 31.1 with no catalogue; nothing was
>   left waiting for a sample. (The layer's peak there, 13–15 ms, is wall time across the throttle's 12 ms stops.)
> - **Reviews** (code, accessibility; nothing critical; one high). Fixed: catalogue objects had no keyboard path to
>   their card (high): a search under the switches finds any loaded object by name or catalogue number and flies to
>   it; the live status says the file's state only (its age moved to a plain note, so it does not speak each minute),
>   and "Try again" sits outside it and hands focus to it; the card reads "413 to 423 km" and gives the NORAD number
>   and the international designator their own rows; the off switch's track has a 3:1 edge (project-wide); counts
>   say "satellites" to a screen reader; lists keep their role. The layer skips its walk when the clock stands still
>   and nothing changed, judges ages at the exact time (the card and the globe agreed only to the hour), stays working
>   while objects wait for a sample with the clock paused, and registers a hold only with a governor; the file check
>   refuses a catalogue number twice; an aborted load goes back to "off"; a link no longer waits forever when the
>   curated file fails; a link never flies to an object the clock hides. Written down, not fixed: the switches are
>   22 px high (they pass through the spacing exception, and are the site's switches everywhere) and announce as
>   checkboxes (the site's choice); a curated satellite could be drawn twice only if the fleet changed after its file
>   loaded, which it does not; `GlobeView.tsx` is 688 lines.
> - **Fixed on the way.** Python feed records are held to the page's bounds (one bad record would have made the page
>   refuse the whole file); `unpack` is safe on a first run; the workflow's fetch steps were dry-run in a clean clone.
>   Two raw right-to-left overrides in test sources are now built in code.

### Stage 3: orbit rings

> **Changed before building (2026-11-22).** The station models move to stage 6. The ISS is about 109 m across: at
> 1,440 × 900 and a 60° field it spans 85 px from 1 km, 17 px from 5 km, 1.7 px from 50 km and 0.3 px from 300 km, so
> "within a few hundred kilometres" would draw nothing. True scale is seen only while following the station, and
> following a catalogue object is stage 6's stand-in entity; an enforced minimum size would show a station as large
> as a country. So the models come with riding (stage 6), true scale, and their gates (marks: passed above; Draco and
> WebP under the CSP: checked there, in the built page, with a Pages base path).

- **The selected object's ring**: one period from SGP4, sampled from half a period before the clock's time to half
  after (the seam sits opposite the object), in the inertial frame (TEME), drawn by a polyline collection whose
  model matrix turns it by the same GMST the points use, so it turns with the Earth without being recomputed. It is
  recomputed when the clock has moved 10 minutes of clock time from the ring's own time (the plane precesses: the
  ISS's by about 5° a day) or the selection changes. A pure function, tested: the object's own drawn position lies
  on its ring within 1 km, at its time and minutes later.
- **A class's rings, from far away**: for the classes above low orbit only (navigation and geostationary), drawn
  faint in the class's ink when the class is shown and the camera is more than 60,000 km from the Earth's centre
  (inside that the shells surround the camera). Low-orbit classes get no class rings: 900 rings tangle into a ball
  over the poles and their planes drift by degrees a day, so they would need recomputing continuously; their
  objects still get the selected ring. Class rings are computed in idle slices (like decoding) and recomputed each
  day of clock time (a GPS plane drifts 0.04° a day).
- Adding, removing or recomputing a ring wakes the globe; a paused-clock e2e case checks a ring appears.
- Gates: frame time with the selected ring, and with both classes' rings from far (1.5×, uncapped, as stage 2).

> **Stage 3 as built.** `catalogue/ring.ts` (pure): `orbitRing(satrec, atMs, points)` samples one period with the
> node's secular drift (`satrec.nodedot`) taken out, and `ringAngle` turns it by that drift less GMST. Points are even
> (the middle one is the object) and scale with eccentricity to about one degree of arc a step at perigee (360 for a
> circle, over 3,000 for a Molniya-like orbit, at most 4,096). Tested over the committed file: the ISS, a GPS, a
> geostationary satellite and the most eccentric orbit stay on their rings within a chord's depth (r (1 − cos 0.5°):
> 0.3 km low, 1.6 km geostationary) for an hour of clock time. `catalogue/rings.ts` draws them as Primitives, not a
> PolylineCollection: a collection rebuilds its vertices whenever its model matrix changes (`updateMode` sets
> `_createVertexArray`), a Primitive only moves its bounding spheres. The selected ring is a 1.5 px `PolylineGeometry`
> made at once; each ringed class is one Primitive of 1 px `SimplePolylineGeometry` lines built in Cesium's workers
> (the layer holds the globe drawing until they arrive, so a paused clock still gets them), the geostationary belt
> fainter (α 0.14 against navigation's 0.3: its 533 rings lie almost on one another). The tab and the card say so.
> **Gate** (Arc, 1.5×, uncapped, median / p95 ms): the ISS card open at one view, ring 0.8 / 7.6 at ×60 and
> 0.8 / 3.7 at ×3600 against 0.7 / 6.7 and 0.7 / 3.7 without (clock moved 30 days so it is not drawn); from
> 150,000 km with every class on, 663 class rings 0.9 / 1.5 and 1.1 / 4.1 against 0.7 / 1.8 without. **Passes.**
> Review (code; nothing critical or high). Fixed: a ring SGP4 could not make was tried again every frame (now
> remembered, retried after an hour of clock time); class rings were dropped before their replacements were built, so
> at a day a second they blinked (now swapped once all are ready); at high clock speeds a ring was rebuilt every
> frame (now at most every 0.5 s, class rings every 10 s, of wall time); the hold was raised and lowered in one frame;
> class rings were gathered by copying arrays; the hold's owner is per feed. Tests now run the clock both ways and
> check where along the ring the object is. Written down: class rings judge ages when made, so within a day of a clock
> jump backwards a ring can stay for an object whose dot the age rule has just hidden; `rings.ts` has no unit tests
> of its own (it needs a scene): the two e2e cases cover a paused clock, deselection and far/near.

### Stage 4: the uncertainty band

- Along each curated satellite's track, a band as long as its measured error (`predictedErrorKm`) ahead and behind
  the dot, in the uncertainty ink. The satellite card says what the band is.

> **Stage 4 as built.** `satellites/band.ts` (pure): `bandHalfKm` takes the measured error at the elements' age (either
> side of their epoch) through the shared rule (`uncertaintyInk`, measured → a band that long); `bandPoints` samples
> the orbit from that far behind to that far ahead (time = error ÷ inertial speed, nine points, so a 2,000 km band
> still follows the curve), turned Earth-fixed by the clock's own sidereal angle so it lies under the dot. Tested: the
> middle point is where the dot is drawn (within 5 m) for four curated satellites; its length along the path is twice
> the error (2, 50 and 800 km); a long one is curved; no error draws nothing. Drawn in `satellites/entities.ts` as a
> pale 8 px line in the dot's own ink (α 0.3) when the track is (with the detail, or for the selected or hovered
> satellite), never for a satellite past its age limit. The card's How sure sentence names it; an e2e holds the
> drawn length to the error the card states (within its rounding) and checks it goes with the card. It is drawn to
> scale, so at the home view it hides under the dot (errors are tens of kilometres at most: a tenth of a swath at the
> age limit) and shows when near: 30 km for Sentinel-2C at four days. **Gate** (Arc, 1.5×, uncapped, Satellites tab
> open so every track and band is drawn; median / p95 ms): 1.4 / 6.4 at ×60 and 1.4 / 5.7 at ×3600, against
> 1.1 / 4.1 and 1.1 / 5.1 for the same build without bands. **Passes.**

### Stage 5: what is watching this place?

- A section of the point card, collapsed under its heading: the next passes (today's list, moved here), "Galileo
  over your head" (how many are above 10° now, with a small sky plot of all GNSS satellites above the horizon, by
  constellation), and "Sky tonight".
- Sky tonight is ported from God's Eye View's `src/data/satellitePass.js`: passes in the next 24 hours from the
  `visual` group and the two stations, kept when the satellite is sunlit, the place is in darkness (the Sun below
  −6°) and it climbs above 10°. Each pass: rise, highest and set times, directions, highest elevation. Brightness is
  not estimated (the catalogue has no sizes); the list says so.

> **Stage 5 as built.** `watching/`: `passes.ts` (the port; ledger row), `sky.ts` (constellation from CelesTrak's group,
> the navigation satellites above the horizon, `overhead` above 10°, Sky tonight's candidates and its search in 8 ms
> idle slices with an abort), `compass.ts`, `SkyPlot.tsx` (north up, east right; the constellation is the mark's
> shape, Galileo filled in the accent, with a text legend of counts; the plot's name gives the counts too), and
> `WatchingSection.tsx`, a disclosure after "Who photographs it next" in the point card (through a `watching` slot).
> Opening it asks for the catalogue (`useCatalogue().need()`, nothing drawn); closed, nothing is fetched. Sky tonight
> is worked out for six-hour blocks of clock time, thirty hours ahead, and shows the passes of the next day from the
> clock's time, ten at most, each opening its object's card; times in UTC like the clock. **Departure:** the next
> passes stay where they are, above the section, rather than moving into it: they are this site's own answer about a
> place (when it will next be photographed) and a collapsed heading would bury them. **Measured** (Arc, Rome, 24 h):
> Sky tonight over 174 candidates takes 2.4 s on the desktop and 1.9 s at the phone size, in slices with no long task;
> it found 166 passes (CelesTrak's visual group is mostly bright rocket bodies), the first INTERCOSMOS 25 at 16:06 UTC
> (civil dusk in Rome then is about 16:10 UTC; its high orbit stays sunlit); 11 Galileo satellites were above 10°.
>
> **Stages 4 and 5 reviews** (TypeScript and accessibility; nothing critical or high), fixed in b8d8c00 and after: the
> band stops a quarter of an orbit each way, with 9 to 41 points (one each 60 s of the path), and the satellite card
> says when the error reaches past it; the port's step and Sun inputs are checked again; Sky tonight leaves out orbits
> slower than four a day (none of them can be seen with the eye, and one in view all day made a long task); one live
> region for the whole section; a failed search says so and can be tried again; the last block's passes stay until
> the next block's are ready; directions in words; headings at the card's level; the sky plot's rings at the 3:1
> marks grey; the retry buttons are full-size buttons (they were 22 px links). After the reviews, a pass under way at
> a block's start (18:00 UTC is a winter dusk in Europe) showed the block's start as its rise: the search now starts
> half an hour before its block and runs half an hour past thirty hours. Written down: the band is the orbit's arc
> turned under the dot at one time, about 1° of longitude off the ground track for a 2,000 km band, which the card's
> "along its path" rounds off.

### Stage 6: ride an observation satellite

- Riding a curated satellite with a swath frames the swath from above and behind, and offers "See the newest
  picture here": it opens the point card at the ground beneath with today's consent press. Nothing is sent before
  that press.
- **Following a station, with its model** (moved from stage 3): the ISS and Tiangong cards offer "Follow it"; the
  camera follows a stand-in entity 1–2 km away, where the model is drawn at true scale along the velocity, loaded on
  that first follow (the load wakes the globe). NASA is credited for the ISS model (no endorsement implied; never in
  promotional images such as og.png), God's Eye View for the reduction and the Tiangong model; rows in
  THIRD_PARTY_NOTICES.md and About. Draco and WebP checked in the built page, with a Pages base path, listening for
  `securitypolicyviolation`; no `.glb` fetched at landing or when the stations class is switched on.

> **Stage 6 as built.**
> - **Riding.** Cesium follows a fast mover in its orbit's frame (x along the velocity, z away from the Earth), not
>   east-north-up as the old comment said, so the old offset sat 2,600 km to the side. It is now 1,500 km behind and
>   900 km above (`RIDE_ALONG_OFFSET`). While riding a Sentinel-2 (only: this site's 10 m pictures are Sentinel-2's,
>   and another satellite's ride would promise a picture it did not take), the card offers "See the newest picture
>   here": the point card at the ground beneath, with its own consent press; `e2e/ride.spec.ts` checks that nothing
>   reaches Element 84 or Amazon before it, and that Landsat 9's ride offers nothing.
> - **Following a station.** `catalogue/follow.ts` and `useFollow.ts`. The camera follows a stand-in entity (a 5 px
>   dot while the model loads, transparent after: Cesium updates a tracked view only for an entity it draws) at SGP4's
>   place; the model is a Primitive placed each drawn frame at the same place, turned by the inertial velocity (the
>   frame the camera follows in, so the two agree). `Model.fromGltfAsync` on the first press; the render governor is
>   held until the model is ready. The card says "Loading the station's model (3.0 MB) from this site…" in a live
>   region, then the credit and that it is drawn where SGP4 puts it, which may be kilometres from the real station.
>   Once drawn, the station's own catalogue point steps aside (`stepAside`), since it is reckoned between samples and
>   sat some 70 px from the model. **Departure:** the camera starts some 400 m from the ISS and 200 m from Tiangong
>   (a few times each one's size), not 1–2 km: at 1 km Tiangong is 5 % of the view's width; the wheel zooms out.
> - **Found and fixed:** pressing "Follow it" (or "Ride along") while the camera still flew to the object from
>   opening its card left the follow 8,600 km away, where the flight ended; both now cancel a flight in progress.
> - **Measured** (built page under `/eoatlas/`, Arc): ISS model ready 1.1 s after the press, Tiangong 0.5 s;
>   `/eoatlas/models/iss.glb` fetched once; no `securitypolicyviolation` (the CSP already had `'wasm-unsafe-eval'`
>   and `worker-src blob:` for Draco); 240 frames drawn in 4 s with the clock running. On a phone the half-height
>   sheet covers the station; at its peek the whole station shows (the sheet's handle, as for riding along).
> - **Landing weight (gate: "unchanged").** Measured on the built pages, ea131ed against this one: the same 34
>   requests, no model and no feed; the landing's app JavaScript 4,304 → 4,323 kB raw, 1,168 → 1,177 kB gzipped.
>   **Departure:** +9 kB gzipped (0.8 %), the watching section and the follow code imported with the globe rather than
>   lazily. The models' glTF files hold no external reference (no buffer or image URI), so nothing beyond this site is
>   fetched through them.
> - **At the tablet width** (768 px) an open Satellites drawer and the card together cover the followed station (as
>   they do a ride); closing the drawer shows it. Written down.
> - **Not fixed, written down:** a pressed "Ride along" or "Follow it" looks like the unpressed one (both accent
>   filled; phase 1's styles), so the state shows only in the view and the text under it. A follow keeps the elements
>   it started with if the catalogue file refreshes meanwhile (an hour's drift at most).
> - **Review (React), fixed:** each follow holds the render governor under its own name (a late failure of an earlier
>   model let go of a newer one's hold); SGP4 failing mid-follow lets go instead of freezing the camera with the card
>   still saying it follows; letting go by the button or the card's close flies back out over the station instead of
>   leaving the camera a few hundred metres from where it was; "See the newest picture here" ends the ride first and
>   flies down to the ground (2,400 km, as for any place opened); the ready state is said in the live region; SGP4
>   runs once per clock time for the stand-in and the model together.
> - **The full Playwright suite** (79 tests) after stage 6: two failures, neither from phase 3. The overlay key's
>   reading hovered once, and when the globe under the cursor was not drawn yet nothing read until the next move: the
>   test now keeps moving the cursor a little until it reads (as a visitor would). The fire test's "the cloud before is
>   hatched" fails four times in four on ea131ed (the last commit whose suite was green) as on this one; it passed
>   earlier the same morning on both. The final run (76 of 79) failed the vegetation view's "the cloud is hatched"
>   instead, and two render tests that pass when run alone; the full suite on ea131ed fails those same two render
>   tests in the suite (69 of 72, with the overlay test from before its fix), so all of these predate phase 3. Not the base imagery: the stripes are light grey at 82 %,
>   so no picture beneath can bring them under the test's 150. Likely the 2-texel stripes averaging out with their gaps
>   when the finest level is drawn under a screen pixel, which depends on which level has arrived (the machine was
>   heavily loaded, 20 GB of swap in use). **Open:** the two hatch checks, to look at with the machine quiet.

## Default choices

- Classes come from CelesTrak's groups only (no UCS database): coarser, but nothing else to licence.
- Starlink is off and a separate file; the catalogue is off at landing.
- Catalogue objects older than 14 days are not drawn; their error is not measured, so no band.
- Sky tonight gives no brightness, only that a pass is sunlit against a dark sky.
- Samples of the feeds are committed so the site works before the jobs run; their age shows.

## Verification

`make check`; the Playwright suite (new: the landing page fetches no feed; a class switched on draws its points and
fetches only its file; a catalogue card's age sentence; Sky tonight and Galileo on a point card from fixed feeds; the
ride's offer sends nothing before the press); the frame gate on the GPU; screenshots at the four sizes; code, React,
accessibility and security reviews (the workflow too).
