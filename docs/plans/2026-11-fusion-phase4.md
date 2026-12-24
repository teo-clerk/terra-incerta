# Phase 4 of the fusion: launches, fires, cyclones

The planning pass for phase 4 of `docs/plans/2026-11-fusion.md`, written 2026-11-22 after phase 3 was verified.

**How this phase started.** As with phases 2 and 3, this pass is committed first and the work goes ahead on `fusion` with conservative defaults, listed under "Default choices". Phases 2 and 3 are built and verified; moving `main`, publishing and the public repository stay separate decisions.

## What a visitor gains

- **Launches.** The next launches and the last few, from Launch Library 2: a mark at each pad when the Events tab
  shows launches, and a card with the rocket, the mission and its orbit, the window, the status in words, how precise
  the time is ("to the second", "sometime in December"), and links to the webcast and the provider.
- **Fires, three ways.** NASA's satellites' fire detections of the last 24 hours, joined into fires (each one says
  how many times it was seen, by which satellites, when first and last, how strong); the mapped perimeters of the
  United States' current wildfires (NIFC); and both of them inside the wildfire cards that already exist, beside the
  10 m before and after. Where the site has measured the burned area at 10 m, the card puts it beside the mapped
  perimeter's area.
- **Cyclones with their forecast.** Every basin's tropical cyclones with their track, their forecast and its cone
  (GDACS for the world, NOAA's National Hurricane Center for the Atlantic and the Pacific east of the date line), in
  the storm cards that exist today, drawn in the shared uncertainty ink. Out of season the cards and the drawer say
  there is no active cyclone, rather than showing nothing.

## Gates, checked before building

| Gate | Result (2026-11-22, generic User-Agent, no key, no personal detail in any request) |
|---|---|
| Launch Library 2 terms | FAQ, read: "You are free to use the data in any way, shape, or form, and share what you create with it. Please refrain from forwarding it without adding value." Attribution encouraged, not required: "Launch data: The Space Devs, Launch Library 2". Images carry their own licences (CC BY-NC 2.0, "Unknown", NASA's guidelines seen): **no image is republished**. |
| Launch Library 2 limits | 15 calls an hour for anonymous callers (its throttle endpoint, fetched). The job makes 2 calls a run (upcoming 30, previous 10), every three hours. GitHub's runners share addresses, so a 429 keeps the last file. `upcoming/?limit=30`: 262 kB normal mode, 960 kB detailed (saved answer, detailed). |
| FIRMS without a key | The near-real-time global CSV files download without a MAP_KEY: `firms.modaps.eosdis.nasa.gov/data/active_fire/{noaa-20-viirs-c2,noaa-21-viirs-c2,modis-c6.1}/csv/*_Global_24h.csv`. Today: NOAA-20 5.25 MB (63,153 rows), NOAA-21 4.60 MB (55,309), MODIS 0.89 MB (11,564). The Suomi NPP files hold a header only since 12 Nov: not used. NASA: "NASA supports full and open sharing of data"; its citation is in About. |
| FIRMS density | 130,026 detections in 24 hours, 118,553 not low-confidence. Joined where neighbours touch on a 0.05° grid: **15,299 fires** (5,865 seen at least 3 times), 368 kB, 134 kB gzipped. More points than Starlink's 11,203, which failed the frame gate, but Starlink's cost was rewriting every position each frame; fires do not move. Frame gate in stage 3, with the fall-back of drawing fires seen at least 3 times. |
| NIFC perimeters | `WFIGS_Interagency_Perimeters_Current` FeatureServer, GeoJSON, 7 fields, `geometryPrecision=3`, `maxAllowableOffset=0.01`: 54 perimeters, 177 kB (24 kB gzipped). Terms: a liability disclaimer, no use restriction ("NIFC / WFIGS" credited). Summer is larger: capped (below). |
| NHC service | Two NOAA map services. `NHC_tropical_weather` has a slot per storm (AT1–5, EP1–5, CP1–5: 400 layers); **`NHC_tropical_weather_summary` holds every storm in one layer each** (forecast points 5, forecast track 6, forecast cone 7, past points 10; fields read), so four queries a run cover all storms. Chosen. `CurrentStorms.json` gives the storm list. Today every storm layer is empty (the season ends 30 Nov): NOAA's public-domain terms ("shall not be modified in content and then presented as official government material"). |
| NHC verified live | **Not until the next storm.** The fixture is built from the layer schemas read today and NHC's 2023 sample of `CurrentStorms.json`, and says so. |
| GDACS | Event list (`gdacsapi/api/events/geteventlist/SEARCH?eventlist=TC`): 23 events, 32 kB, two current (XAVIER-26, AKVAN-26; AKVAN's last episode 19 Nov). Geometry per event: XAVIER's 319 kB holds a centroid, 11 track lines, wind areas (green, orange, red) and one "Uncertainty Cones" polygon. **A cone is confirmed for one event only.** Terms: automatic, "not reviewed by human experts", as is; credit "GDACS (UN OCHA/UNOSAT, EC JRC/ECHO)". robots.txt asks one request a minute, between 04:00 and 06:45 UTC: **one run a day in that window**, so a GDACS cone can be a day old (its rule below). AKVAN's geometry is read on the first run inside the window (stage 4); an event without a cone is drawn with its track only, and its card says so. |
| Privacy | No new host: every file rides with the site; links in cards (webcasts, GDACS reports, NHC advisories) are followed only when the visitor presses them. The CSP does not change. |
| Landing weight | Phase 3 missed its "unchanged" gate through static imports (+9 kB gzipped). This phase adds a Playwright check first (stage 0): the landing page fetches no feed file and no family's code, and its app JavaScript stays within 4,350 kB (4,323 kB measured at 9655863). |

## Departures from the roadmap

- **No FIRMS key.** The keyless CSV files replace the keyed API, so there is no key to keep from the job that runs
  the project's dependencies, and no key-only job.
- **The parsers that matter are God's Eye View's server code,** not the three browser files the roadmap names: its
  browser only calls its own `/api/...` routes. `server/providers/cyclones.js` (`parseCycloneStatus`,
  `attachCycloneGeometry`), `src/data/firmsCsv.js` and `firmsAdapt.js`, `src/layers/perimeters/records.js` and
  `src/layers/launches/model.js` (`normalizeRocketLaunches`) are ported **to Python**, into the feed job, with their
  tests rewritten for pytest; what stays in the browser is small (confidence words, the fire-strength ramp, ages) and
  is ported to TypeScript. `PORTING.md` gains a Python header form: `# Ported from God's Eye View 0.3.0 (MIT, © 2026
  Bilawal Sidhu): <path>`.
- **Upcoming launches too.** God's Eye View keeps only launches of the past 30 days (`net__lte=now`, detailed mode).
  The job asks for the next 30 and the last 10, in normal mode (a quarter of the bytes).
- **JTWC is not fetched directly.** God's Eye View reads JTWC's feed and KMZ files for the western Pacific and the
  Indian Ocean. GDACS carries JTWC's tracks with cones, so the job asks one source fewer.
- **InciWeb is not scraped** (God's Eye View reads its pages for links): a perimeter's card links to nothing it would
  have to scrape.

## How it is built

New families get their own folders, each a lazy chunk loaded the first time its switch is on: `web/src/launches/`,
`web/src/fires/` (detections and perimeters), `web/src/cyclones/`. Feed jobs live in `src/eoatlas/feeds/`
(`launches.py`, `perimeters.py`, `firms.py`, `gdacs.py`, `nhc.py`). The wiring sits in hooks, not in
`globe/GlobeView.tsx` (707 lines).

### Rules for outside data (every feed job)

- Bytes capped per answer before it is parsed (LL2 2 MB, each FIRMS file 40 MB, NIFC 4 MB a page and 5 pages, NHC
  2 MB a layer, GDACS 1 MB a call). Records capped (launches 40, fires 20,000, perimeters 400, cyclones 32).
- Strings cut to the envelope's 500 characters; names to 120. Links kept only if `https:`. Coordinates kept only
  inside ±90°/±180°; times only if they parse with a zone and lie within a year of the run.
- Polygons: vertices rounded to 3 decimals (about 100 m), simplified until a perimeter has at most 2,000 vertices
  and a cone at most 400; anything still larger is left out and counted in the log.
- **Each feed stands alone.** One command per feed; a feed that fails (an error, a 429, a malformed answer) leaves
  its last good file untouched on the feeds branch, so the page sees it age into "stale" by itself. A feed made of
  several sources (FIRMS's three files, GDACS's events) that loses one publishes the rest with `partial` naming the
  missing source. No feed's failure stops another feed or the deploy.

### Duplicates with EONET

EONET already lists wildfires and storms. A new record that is the same event **enriches that event's card and is
drawn on its mark**; only a record with no match gets a mark of its own.

| New record | Matches an EONET event when | Then |
|---|---|---|
| Cyclone (GDACS or NHC) | its name without the class word and year ("XAVIER-26" → "xavier") is in the EONET storm's title, and its latest position is within 500 km of the storm's latest report | the storm card gains the forecast, the cone and the source's track; the cone and forecast track are drawn from the storm's mark |
| Perimeter (NIFC) | the EONET wildfire's latest report is inside the perimeter or within 10 km of its edge | the wildfire card gains the mapped area, its date and the containment; the outline is drawn under the mark |
| Fire (FIRMS) | its centre is within 10 km of an EONET wildfire's latest report | the wildfire card says how many detections FIRMS made near it in the last 24 hours, and when |

NHC and GDACS describing one storm: NHC's is kept (the official forecaster, every three hours rather than daily) and
GDACS's left out. Unmatched cyclones, perimeters and fires are drawn as their own marks, hidden at landing like every
event (phase 1's reveal rules), shown from the Events tab.

### The clock

| Family | Drawn at the clock's time when | Away from that |
|---|---|---|
| Launches | the launch's time is within a day before the clock and 14 days after | the drawer says which span the file covers ("the next 30 launches from 22 Nov"), and the card says the status is as of the file's time |
| Fire detections | the fire was first seen at or before the clock and last seen at most 24 hours before it | before the file's 24 hours: nothing, and the drawer says detections cover the last 24 hours only |
| Perimeters | the clock is within two days of the file's time and after the fire's discovery | the drawer says the perimeters are those of the file's date |
| Cyclones | the clock is after the storm's first track point and before its last forecast point; before the forecast's issue only the track up to the clock is drawn (the forecast had not been made) | the cone is drawn in the shared uncertainty ink, fading with its age: a GDACS forecast is at most a day old when fresh, and its card says when it was issued |

Each family also registers this span (`feeds/spans.ts`), and the clock's popover says which families have nothing
at the thumb's time.

### Stage 0: rules and seams (nothing visible changes)

Tests first, then:

- `e2e/landing.spec.ts`: every same-origin request at landing; none under `data/feeds/`, none of the families'
  chunks, app JavaScript within 4,350 kB.
- `src/eoatlas/feeds/outside.py`: the rules above (byte-capped fetch with the generic User-Agent, https links, text
  and coordinate checks, vertex rounding and simplification), and `run_feed` (one feed, its last file kept on
  failure, its log line).
- `web/src/feeds/load.ts`: fetch a feed file, check its envelope and its records with the family's guard, report the
  feed's state. `web/src/feeds/spans.ts`: the families' spans and the sentence for the clock.
- `web/src/events/match.ts`: the matching rules above, pure.
- `PORTING.md`: the Python header form.

### Stage 1: launches

- Job: `python -m eoatlas.feeds.cli launches` (two calls), the ported normaliser (pad, provider, rocket, mission,
  orbit, window, status, `net_precision`, webcast and info links; no images), `launches.json`, a committed sample
  from the saved answer of 2026-11-22 plus one call for the previous ten.
- Page: `launches/` decodes the file, draws pad marks (several launches from one pad share it), lists launches in the
  Events drawer under their own switch, and opens a `LaunchCard`. A deep link `#/?launch=<id>`.
- e2e: no launch file at landing; the switch fetches it once; the card names the pad and the window; a link that is
  not https is not drawn.

### Stage 2: fire perimeters

- Job: `perimeters` (one to five pages), the ported normaliser, simplified outlines, `perimeters.json`, sample from
  the saved answer.
- Page: outlines as ground polylines under the wildfire marks; matched wildfire cards gain the mapped area, its date
  and the containment, and, when the 10 m burned area has been measured, "measured burned at 10 m: 21 km²; mapped
  perimeter: 23 km²", with the reasons they differ (the perimeter includes unburned islands; the 10 m count leaves out
  cloud and low severity). Unmatched perimeters get a card of their own.

### Stage 3: fire detections

- Job: `firms` (three files), the ported CSV parser and adapter (confidence words and MODIS's percentage; low left
  out), fires joined on the 0.05° grid with their centre, extent, count, strongest and summed fire radiative power,
  first and last time, satellites and the day/night split; `fires.json`, sample from the saved answers.
- Page: one static point collection, sized by strength; the fire card ("seen 34 times in the last 24 hours by VIIRS
  on NOAA-20 and NOAA-21 and MODIS; first at 03:12 UTC, last at 14:40; strongest 56 MW"), what a detection is and is
  not (a 375 m or 1 km pixel hotter than its surroundings: a gas flare or a volcano can be one), and "See the newest
  picture here", which opens the point card at the fire's centre (the 10 m consent press unchanged). Matched wildfire
  cards gain the detection line.
- **Frame gate** on the Arc with the GPU flags: all fires drawn, at the default clock and while turning the globe;
  the median may rise by at most 1 ms and the share of frames over 20 ms must not rise. If it fails, fires seen fewer
  than three times are not drawn and the drawer says so.
- What this adds over the GIBS hot-spot layer already in Layers: that layer is a picture of the same pixels, with no
  times, counts, strengths or satellites, and nothing to press.

> **Built 2026-11-22.**
> - **Departure: wide areas split.** Joining every touching cell chained November's savanna burning into "fires"
>   240 km across (27 over 100 km). A fire wider than 30 km is now split into 0.25° pieces, each saying how wide the
>   whole area is. Sample (FIRMS, 22 Nov, 24 h to 09:36 UTC): 91,310 detections, 14,091 fires (1,455 pieces of wide
>   areas), 761 kB, 224 kB gzipped, fetched only when the family is wanted.
> - **Frame gate passed** (Arc, ANGLE GL, 1440×900 at 1.5×, the Events drawer open, 11,126 fires drawn at the
>   clock's time). Uncapped median / p95, detections off → on: default clock 2.20 / 6.2 → 2.30 / 6.3 ms; ×60
>   2.10 / 6.6 → 2.20 / 6.9 ms; turning the globe 3.30 / 9.2 → 2.70 / 7.6 ms. With vsync, while turning: frames
>   over 20 ms 0.3 % → 0.0 %. Every fire is drawn (`MIN_DETECTIONS_DRAWN = 1`).
> - A fire dot on an EONET wildfire stays drawn (the flame says a wildfire, the dots where it burned) and its card
>   names that wildfire; the wildfire's card counts the detections within 10 km.

### Stage 4: cyclones from GDACS

- Job: `gdacs`, run once a day by its own schedule inside 04:00–06:45 UTC (the command refuses outside that window),
  one request a minute: the event list, then the geometry of each current cyclone (at most 8). Track, forecast
  points, the cone and the wind areas, `cyclones-gdacs.json`; sample from the saved answers.
- Page: matched storm cards gain the forecast and the cone; unmatched cyclones get marks and cards. The cone is drawn
  with the uncertainty ink and its card says what it is ("where the centre is expected to be about two times in
  three; the winds reach beyond it") and that GDACS's alerts are automatic.

> **Built 2026-11-22.**
> - GDACS numbers its track segments by class, not along the path, and leaves some forecast segments unflagged
>   (XAVIER's last one). The job orders points by their own times (each point's "MMDDHHMM" key, its year taken
>   nearest the forecast's issue) and calls a point forecast when it is after the issue.
> - The sample is the saved answer of 22 Nov: XAVIER-26 with 20 track points, 5 forecast points and its cone;
>   AKVAN-26's geometry was not asked outside the visiting hours, so it has its place only and the file is partial.
> - Departure: the wind areas (60, 90 and 120 km/h) are not kept; the card says the winds reach beyond the cone.
> - The page's cone is a pale wash of the cyclone ink faded by the shared uncertainty rule (full for two days after
>   the issue, then fading); a matched storm keeps its EONET mark, and its card gains the forecast.

### Stage 5: cyclones from NHC

- Job: `nhc`, every run: `CurrentStorms.json` and the summary service's layers 5, 6, 7 and 10, joined by storm
  (the port of `parseCycloneStatus` and `attachCycloneGeometry`; NHC's speeds in mph turned to knots, as there);
  `cyclones-nhc.json`. The sample is today's real answer (no active storm) plus a fixture built from the schemas.
- Page: NHC's forecast replaces GDACS's for the same storm; the empty state ("No active cyclone in the Atlantic or
  the eastern Pacific, as of 14:41 UTC") is tested.

> **Built 2026-11-22.** No storm was active (the sample is today's real answer, empty). The storm layers are read
> as their schemas describe them, and the tests use fixtures built from them; **NHC is not yet verified live** with
> a storm in it. Forecast points are timed by `validtime` ("DD/HHMM"), else by `tau` hours after the advisory's
> synoptic time (NHC's convention). NHC's record of a storm replaces GDACS's (same name, within 500 km); each file
> stands alone on the page, and the drawer names one that did not load.

### Stage 6: the clock's spans, words and sources

- The clock's popover says which families have nothing at the thumb's time.
- About (sources and credits), `SOURCES.md` (an addendum with every term quoted above), `THIRD_PARTY_NOTICES.md`
  unchanged unless code is ported with its own notice, `PORTING.md` rows for every port.
- `feeds.yml`: the new commands, each its own step that may fail alone; the GDACS schedule.

> **Built 2026-11-22.** Each family reports the span of time it has data for (`families/familySpans.ts`, from the
> same rules that draw it), and the clock's popover names the ones with nothing at its time. About lists the five
> sources with their terms and says the browser contacts none of them; SOURCES.md has an addendum. `feeds.yml` runs
> launches, perimeters, fires and NHC every three hours, each its own step that may fail alone (restored from the
> feeds branch first, so a failure keeps the last file), and GDACS on its own daily schedule at 04:07 UTC; the
> publish check accepts the six feed files and checks each shape. `pages.yml` lays all six over the site.
> `make event-feeds` adds NHC; `make gdacs-feed` is new.

### Verification

`make check`, the full Playwright suite, screenshots at four sizes (launches, a wildfire with its perimeter and
detections, a cyclone with its cone, the empty cyclone state), the frame gate's numbers, the landing check, code,
React, Python and **security** reviews (the security review also covered phase 3's stages 3 to 6, which had none).

> **Verified 2026-11-22.**
> - **Checks.** `make check` green: 397 Python tests (89 % coverage), 769 unit tests, bundle audit clean. Full Playwright
>   suite: 100 of 101 passed; `globe.spec.ts:472` (a phase 3 test) failed under load twice and passes alone.
>   Landing budget: the page fetches no feed file and no family's code, and its script measures 4,443,384 bytes
>   (4,339 kB) against the 4,350 kB budget: about 10.8 kB of room for phase 5. The test now reports the figure.
> - **The jobs on real answers.** After the review fixes, each job was rerun with `--saved` on the answers saved at
>   its sample's time: launches, fires and both cyclone files come out identical; perimeters the same 54 records,
>   now largest first (committed), with nothing in `partial`. `run_feed` refuses a file with a repeated id. The
>   frame gate's numbers are stage 3's (fires: 11,126 drawn, no change in median or 95th percentile).
> - **Screenshots** at 1440×900, 1232×640 (2×), 768×1024 (2×) and 390×844 (3×): launches in the drawer, a perimeter's
>   card (Esau Canyon), a cyclone with its cone and forecast (Xavier), and the cyclone section with NHC's empty state.
>   No page errors.
> - **Reviews** (code, React, TypeScript, Python, security; the security review also covered phase 3 stages 3–6).
>   No CRITICAL finding. The HIGH finding (a repeated or colliding id made Cesium throw while building a layer) and
>   most MEDIUM ones are fixed in `d2ca7ac`:
>   - unique ids in every validator, and collision-proof entity ids;
>   - the jobs keep the page's limits, and leave out one odd row, storm or link rather than failing the feed;
>   - an empty FIRMS or NIFC answer is refused, so the last file is kept;
>   - a deadline per answer, a timeout per workflow step, and a stricter publish check;
>   - the layers are no longer rebuilt when matches arrive.
>   Before verification, `b2743e5` also fixed NHC's gaps: a storm listed but not read is named in `partial`, and only
>   a complete NHC file may say the ocean is quiet.
> - **Written down, not fixed:**
>   - The drawer's status regions announce the count at the clock's time on every change while the clock plays. The
>     live region is also replaced when a family's list takes over from its loading stub, so the first result may
>     not be announced. Both affect the EONET lists too: one shared fix across all drawer sections.
>   - Only the 10 strongest fires have a keyboard path to their card; the others need a pointer.
>   - A failed chunk import may not recover with "Try again" in every browser; reloading does.
>   - One bad record still refuses a whole file. This is the rule since phase 3; the jobs now keep the page's limits,
>     but no Python mirror of the page's validators checks every record before writing.
>   - Clock spans are one range per family, so a gap inside a family's span reads as covered.
>   - A forecast line starts at the last analysed point even while the mark is still moving towards it. A storm with
>     a forecast and no track is hidden until its first forecast point.
>   - `stormKey` treats "TD" as a name, and matching within 500 km bounds the harm.
>   - Rings are checked for closure, not shape: degenerate rings are not tested in Cesium.
>   - The NIFC pages have no stable order (`orderByFields`).
>   - NHC is not verified live: whether a central Pacific storm's geometry can cross 180° as longitudes over 180 is
>     unknown, and so is whether `validtime` carries a zone letter.
>   - **Layout, from phase 1 (fixed after verification):** between 761 and about 1,100 px wide, the side card covered
>     the globe's middle and the search column, and flights centred the place under it (seen at 768×1024). Now the
>     one-sheet layout runs to 840 px (portrait tablets get the phone's bottom sheet), and wider, flights land the
>     place in the middle of the strip between an open drawer and the card. Checked at 768×1024, 820×1180, 1024×768
>     and 1232×640; e2e tests at 820×1180 and 1232×640 (with and without a drawer open). Still cramped: between 841
>     and about 1,040 px wide, a drawer and a card open together leave a thin strip of globe (19 px at 841); the
>     place lands in it, since anywhere else is under a panel. Letting the card win over the drawer there, as it
>     already does over the console's display below 1,120 px, is the likely fix.
>   - `uncertainty.spec.ts:9` failed once under the full suite's load (its waits reach 60 s) and passes alone three
>     times; it reads no screen position.
>   - The test hook `window.__eoatlas` ships in production, gated to development builds and WebDriver.
>   - A geolocated place may enter the shareable link at about 11 m. This is not confirmed; if so, round it to 1 km.

## Default choices

- Launch images are not shown (their licences vary, some non-commercial).
- FIRMS's low-confidence detections are left out.
- Perimeters are the United States' only (NIFC); Canada's and Europe's services are not in this phase.
- GDACS is asked once a day, inside the hours its robots.txt asks for.
- Within NHC's basins its forecast is shown, not GDACS's.
- JTWC's own files are not read; its tracks come through GDACS.
