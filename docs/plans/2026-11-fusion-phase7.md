# Phase 7 of the fusion: moving things

The planning pass for phase 7 of `docs/plans/2026-11-fusion.md`, written 2026-11-23 after phase 6 was verified
(`1c71c35`).

**How this phase starts.** As with phases 2 to 6, this pass is committed first and the work goes ahead on `fusion` with conservative defaults, listed under "Default choices". The master plan calls phase 7 "reduced" and makes each part wait on a gate. Where a gate cannot be checked from here, this pass takes the fallback the master plan already wrote down. Phases 2 to 6 are built and verified; moving `main`, publishing and the public repository stay separate decisions.

## What a visitor gains

- **Ships around Finland and the Baltic, live.** This sits behind a switch that names Digitraffic, the Finnish
  Transport Infrastructure Agency's open service. Once the switch is on, the visitor's browser asks Digitraffic for
  the ships' last reports about once a minute.
  - Each ship moves between its reports along the great circle. It is never drawn past its newest report, and it
    fades with that report's age.
  - A ship whose last report is more than an hour old is not drawn. Half the ships report every two minutes or so; a
    tenth have been silent for nine hours or more.
- **A ship's card.** It shows the ship's name, type and destination as it broadcasts them, its speed and course, how
  old its position is, and a ring as wide as the distance it could have gone since then (the shared uncertainty ink).
  "Follow" keeps the ship in view with a trail of the positions seen this visit.
- **Air traffic over Europe, as of a stated time.** This is a still picture from an hourly scan, for example "as of
  14:15 UTC, 32 minutes ago". The planes do not move, and each card says how old its position is.
- **Where aircraft report degraded navigation.** These are hexagons over Europe and its neighbours, in the bands
  gpsjam.org publishes: under 2 %, 2–10 % and over 10 % of aircraft in a cell reporting low navigation integrity. The
  cell's words say what is measured (aircraft-reported integrity) first, and give "suspected GPS interference" second.
  Avionics faults and old transponders report low values too.
- **"Galileo over your head" learns of it.** When the point card's place lies in a medium or high cell, its Galileo
  line says so, with the scan's time.

## Gates, checked before building

| Gate | Result (2026-11-23) |
|---|---|
| Digitraffic, Baltic ships | **Passes.** Licence: "Fintraffic's open data is licensed under the Creative Commons 4.0 By license". Credit: "Source: Fintraffic / digitraffic.fi, license CC 4.0 BY", with a link to the licence (digitraffic.fi/en/terms-of-service, read today). `https://meri.digitraffic.fi/api/ais/v1/locations` answers a browser: its preflight allows any origin and the `Digitraffic-User` header, which Digitraffic has asked for since 3 Dec 2024 and throttles without (HTTP 429). It sends `cache-control: max-age=60`. One request today returned 781 ships, 15.9–32.5° E and 57.7–65.8° N, 326 kB. Positions were 0.4 minutes old at the newest, 1.6 at the median and over 9 hours at the 90th percentile. `?from=<ms>` returns only the ships that reported since then: 460 ships in 18 kB compressed for the last two minutes. So a browser polls once a minute, cheaply, while the switch is on. It is a **new host for the browser**, so it sits behind a switch that names it. The CSP's `connect-src`, About's privacy section and `SOURCES.md` change in the same stage. |
| World ships (aisstream.io) | **Fails, so ships stay Baltic only** (the master plan's fallback). Its page states no terms, licence or redistribution rule. It says "Direct browser connections are not permitted", and it needs a key from an account. |
| World aircraft (OpenSky) | **Fails, so OpenSky is not used** (the master plan's fallback). Its terms page refused to be read (HTTP 403). Its API documentation says the API is for research and non-commercial purposes. The runner test cannot be made before the public repository exists. |
| adsb.lol, for the interference map and for aircraft | **Passes, within limits.** Its open-data page says "license: ODbL 1.0". Without a key it allows 500 requests a day per IP; over that it answers 429 with `Retry-After`, and the count resets at 00:00 UTC. One request (`/v2/lat/50/lon/10/dist/250`, a generic User-Agent, nothing personal) returned 84 aircraft over Germany at night. Each carried `nic` and most carried `nac_p`: the integrity values the map needs. It sends no CORS header, so the browser never asks it: a job does. Twenty circles of 250 nautical miles (the most it allows) cover Europe and its neighbours. Twenty an hour is 480 a day, inside the 500, so **the scan's extent is these twenty circles and its rate is hourly**. A runner's IP may be shared, so a 429 keeps the last good file, marked stale. ODbL is share-alike for databases: the published files are offered under ODbL 1.0, with the credit, in their envelope (see "Default choices"). |
| Where the job's files live | As before: they ride with the site (`feeds.yml`), up to an hour old, and the page reads them from its own address. **No new host for the aircraft or the map.** The raw-host storage branch would be faster, but it is not taken. |
| Hexagons | GEV bins with `h3-js` at H3 resolution 4. The job writes each cell's corners, so the page needs no H3 code. In the job, the `h3` Python package (Apache 2.0) would be the one new dependency. **Instead,** the job uses its own hexagon grid of about the same size (rows 0.2° of latitude apart, cells widened by 1/cos(latitude)), about 40 lines with tests. The bands and the classifier are ported from `src/layers/gnss/records.js`, but not the H3 cells (see "Default choices"). |
| Landing room | 2,126 bytes are left under the landing budget. Ships, aircraft and the map are lazy chunks, and the landing side needs only their switches. **Room:** the Events, Satellites and Places drawers' lists render only when their drawer is open, as the Layers drawer (already lazy) does, and the console's HUD renders only in console mode. Loading them on opening frees several kB. This is confirmed by `landing.spec`'s measure after stage 0. |
| `GlobeView.tsx` | 782 lines against the 800 limit. The story's wiring (the link, the subject, the give-back, the Escape order) moves into a hook first, with today's behaviour pinned by the existing e2e. |
| GEV's code | `src/layers/vessels/motion.js` (195 lines, MIT): position between fixes along the great circle, never past the newest. It is ported with its tests (`motion.test.mjs`, `motionSegments.test.mjs`). `src/layers/gnss/records.js`: the classifier (NIC < 7 unless NIC 0 with NACp ≥ 10, or NACp < 8, on DO-260 versions 1–2 from ADS-B or MLAT), the one-aircraft discount and the 2 %/10 % bands are ported into the Python job with its tests (`records.test.mjs`). GEV's drawing, cards, photos and cockpit are not taken. |

## Departures from the roadmap

- **Air traffic over Europe, not the world.** OpenSky fails its gate. The interference scan already holds every
  aircraft it saw, so the still picture is drawn from that scan, over the same twenty circles.
- **No ship photos and no cockpit** (GEV's `photos.js`, `cockpitSubject.js`). **No 3D ship models** either: a ship
  is an arrow along its heading (the master plan named GEV's models for tracking).
- **Ships follow the site's clock.** At the clock's time a ship is drawn between the reports seen this visit, or held
  at the last one at or before that time. It is never drawn before its first report this visit, nor once that report
  is an hour old by the clock. So scrubbing back replays the visit, and a clock run ahead shows the last reports
  fading out. GEV holds a vessel at its first fix before it; that change is in the ledger.
- **Tracking is new for ships only.** Satellites and the Space Station already have "Ride along" and "Follow"
  (phase 3).

## Stages

Each stage ends with typecheck, vitest and Playwright green, and a local commit.

### Stage 0: room (nothing visible changes)

- The Events, Satellites and Places drawers' lists and the console HUD become lazy, as the Layers drawer is. The
  existing e2e pins their behaviour.
- The story's wiring moves out of `GlobeView.tsx` into a hook (`globe/useStoryWiring.ts`).
- Measure the landing bytes and the lines of `GlobeView.tsx`.

> **Done 2026-11-23.**
> - The Events, Satellites and Places lists and the console's readout are chunks of their own (`globe/lazyParts.ts`,
>   with the Layers drawer and the story player). Each sits behind an error boundary that offers to reload the page.
>   Pointing at a tab, pressing it or focusing it starts fetching its list, so the list is usually in before the
>   press lands. Two new e2e tests in `drawer.spec`: each list failing to load, and a slow list saying it is loading.
> - Landing JavaScript is 4,445,993 bytes, 8,407 under the budget (2,126 before). `GlobeView.tsx` is 753 lines (782
>   before).
> - `make check` passed (551 pytest, 976 vitest). The full Playwright suite passed 149 of 152 under a load average of
>   about 35. `looks.spec:78`, `looks.spec:107` and `sentinel2.spec:139` passed alone, as they did before this stage.
>   Why those three are sensitive to load is written down for the verification.

### Stage 1: Baltic ships

- `web/src/ships/digitraffic.ts`, pure, tests first:
  - parse the GeoJSON strictly but per record: a record without a 9-digit MMSI, finite coordinates and
    `timestampExternal` is skipped and counted, never the whole answer. In today's sample, 10 of 781 ships reported
    102.2 knots or more (AIS's "that or more"), 4 more reported 58–90 knots while moored or at anchor, and 2 were
    search-and-rescue aircraft (MMSI 111…, speed in whole knots). So a vessel's speed of 102.2 or more, or over
    60 knots, is unknown, and an aircraft's is unknown from 1022. Course 360 and heading 511 are unknown. The seconds
    field says where a position came from: 61 typed in by hand, 62 dead reckoning, 63 positioning system not working;
  - merge an incremental answer into the fleet;
  - drop ships silent for over an hour.
- `web/src/ships/motion.ts`: the port, with its header and a PORTING.md row.
- `web/src/ships/useShips.ts`, a lazy chunk:
  - polls once a minute while the switch is on and the tab is visible, with a generic `Digitraffic-User` value that
    names neither the site nor its owner;
  - asks for what came after Digitraffic's own `dataUpdatedTime` less a minute (not the visitor's clock), and for
    every ship again after an absence of over an hour;
  - backs off on 429 as long as `Retry-After` asks, and on failures doubling, up to 15 minutes;
  - shows the feed's state and age (`feeds/state.ts`).
- Drawn as a `PointPrimitiveCollection`, each ship a dot with a short heading tick, faded by age.
- The switch sits in the Layers drawer as a row that names Digitraffic, as the Meteosat rows do (`ask_first`).
- The CSP gains `https://meri.digitraffic.fi` in `connect-src`. About's privacy section says when it is asked and what
  it sees. `SOURCES.md` gets the terms. `landing.spec` keeps it off the landing page.
- e2e against a fixture: the switch, a ship drawn, one between two reports, one too old, the 429 back-off, nothing
  asked before the switch.

> **Done 2026-11-23.**
> - Built as written, with these changes:
>   - The poller lives in `ships/feed.ts`, the fleet and parsing in `ships/ais.ts`, the mark at the clock's time in
>     `ships/marks.ts`, and the layer, a billboard collection, in `ships/layer.ts`.
>   - The row says "Reported" rather than one of the registry's origins.
>   - The moving-report rule joins the shared one in `uncertainty/ink.ts` (`movingInk`: full strength for a tenth of
>     the limit, then fading to the same faded strength; the reach is speed × age).
>   - The ship ink is mint, `#62f5c4`.
> - **The clock.** The site's clock plays at 60 times by default, so ships aged by the clock would all be gone within a
>   minute. A ship takes the clock's time only up to now. Behind now, the visit's reports replay, aged by the clock.
>   Ahead of now, each ship stays where it last reported, aged by the time now, and the plate says the clock is
>   ahead. Positions are never projected.
> - **Live check, from the built page:** 578 ships from Digitraffic, 71 of them dots, the credit on screen, no console
>   error, and the CSP and the preflight with the header passed.
> - **Landing JavaScript** is 4,450,615 bytes, 3,785 under the budget. Ships' code at landing is about 2.2 kB (the
>   hook and its wiring). The rest is Cesium's shared chunks re-split because the ships' chunk shares the billboard
>   code. **Before stage 4**, the point, event and satellite cards (about 20 kB that render only when a card is open)
>   load on demand as the drawers' lists do.
> - **Checks:** 1,017 vitest (one load timeout in `orbit.test`, which passes alone), typecheck, and e2e: `ships.spec`
>   (6), `landing.spec`, `drawer.spec` and `meteosat.spec`.
> - **Code review of the stage** found no CRITICAL or HIGH issue. It found three MEDIUM and four LOW, all fixed in the
>   next commit:
>   - A visitor's clock that is behind Digitraffic's hid ships. Digitraffic's update time now measures how far the
>     clock is behind, and ages are read on Digitraffic's time. A clock that is ahead is not set back, or a feed that
>     has stopped would look fresh.
>   - A report dated in the future froze its ship. Reports more than 2 minutes ahead of now are now skipped.
>   - The privacy words left out the Origin header, which every cross-site request carries. They now say Digitraffic
>     sees the site's address.
>   - The size limit could be bypassed when no length was given. The answer is now read as a stream and given up
>     past 8 MB (`ships/request.ts`, tested).
>   - With the clock paused, ships stopped fading. The layer and the plate now share one "now" that moves on every
>     30 seconds.
>   - Two live regions said the same thing. There is now one, always mounted, on the globe page.
>   - Turning ships off forgets the visit's trail. The row now says so.

### Stage 2: a ship's card, and following it

- Clicking a ship opens its card.
  - Name, type and destination come from `/api/ais/v1/vessels/{mmsi}`, asked once on opening, behind the same
    switch.
  - Speed, course and position age come from the last report.
  - A ring as wide as `sog × age` uses the uncertainty ink.
- "Follow" keeps it in view with a trail of the positions seen this visit, using the camera follow the satellites
  use.
- The card's link is `#/?ship=<mmsi>`. It opens only once the switch is on; otherwise it says so.

> **Done 2026-11-23.**
> - Built as written, with these changes:
>   - A ship is its own kind of selection (`{kind: "ship", mmsi}`), not a fifth family in `useFamilies`. The families
>     there are files that follow the Events drawer, and ships follow their own switch.
>   - The card, its details request and Follow are one component in the ships' chunk (`ShipCardPanel.tsx`), so the
>     landing page carries only the wiring: 1.8 kB. Landing JavaScript is 4,452,415 bytes, 1,985 under the budget.
>   - Follow tracks a stand-in at the ship's drawn mark from behind and above, as the stations' follow does. Its
>     trail runs through this visit's reports up to the clock's time and ends at the mark.
>   - The ring is drawn only after the newest report (between two reports both are known). It uses the speed that
>     report gives: `movingInk`'s reach, carried on the mark as `reachKm`.
>   - A link opened with ships off loads the ships' code from this site and asks Digitraffic nothing. Its card offers
>     "Turn ships on" beside the host's name, then flies to the ship once Digitraffic's answer has it.
>   - Details are asked once a visit per ship and kept. A 404 shows the MMSI alone.
> - **Checks:** 1,039 vitest, typecheck, and e2e: `ships.spec` (8, three new: the card from a click with its details
>   asked once, the ring and Follow; a link with ships off; a link to a ship not heard from), `landing.spec`,
>   `follow.spec`, `drawer.spec` and `catalogue.spec`.
> - **React review** found no CRITICAL or HIGH issue. Its findings were fixed in the next commit, except the last:
>   - (MEDIUM) A link with a leading zero lost its zeros. Coast stations and groups are not drawn, so the link now
>     takes nine digits not starting with 0.
>   - (MEDIUM) Focus dropped to the page when "Turn ships on" or Follow left the card. The off card has its own key,
>     so the ship's card takes the focus to its heading. Follow stays in place while the ship is not drawn, with
>     `aria-disabled` and the reason.
>   - (MEDIUM) A link's fly-to could wait for a later scrub of the clock. It is now decided on Digitraffic's first
>     answer and never later.
>   - (MEDIUM) A follow ended by a scrub ended silently. Its status line now says why.
>   - (LOW) The follow's state survives a new globe. One label, "Follow it", now carries the pressed state, as the
>     stations' button does.
>   - (LOW) A failed details request is not asked again for a minute.
>   - (LOW, written down) The pick test makes a new occluder for each pointer move, and the trail rebuilds its
>     positions for each frame. This is fine for hundreds of ships.

### Stage 3: the scan (a job)

- `eoatlas feeds air` (`src/eoatlas/feeds/adsblol.py`) makes the twenty requests with a generic User-Agent, stopping
  on a 429. It writes two versioned files in the usual envelope:
  - `aircraft.json`: columnar, with position, altitude, track, speed, callsign and type, each with its age, and the
    scan's time;
  - `gnss.json`: the cells' corners, aircraft counts, degraded counts and bands.
- Both are offered under ODbL 1.0 with the credit.
- The classifier and the bands are ported with their tests; the hexagon grid has its own tests.
- A `make air-feed` target, a committed sample, and a schema test on both sides. It joins `feeds.yml` hourly, in the
  read-only job.

> **Built 2026-11-23, the interference map's half.** `aircraft.json` comes in its own last commit, as planned.
> - **The circles.** 18, not 20, placed from the allowance rather than from a box. They are a hexagonal packing (no
>   gaps between neighbours) over 35–62° N, 10° W–36° E, without six circles: over empty sea, over Russia and
>   eastern Ukraine (no civil traffic, little coverage), and over the Algerian coast. The south-eastern circle moved
>   south to take in Cyprus, Lebanon and Israel.
>   - 18 × 24 = 432 requests a day if run hourly, which leaves 68 spare. `feeds.yml` actually runs every three hours:
>     144 a day.
>   - They cover 10.59 million km², counted from the circles with overlap once. They reach every hot area named in
>     the code's test (the Gulf of Finland, Kaliningrad, eastern Poland, the Black Sea, Romania, Cyprus, Tel Aviv).
> - **A burst limit** that adsb.lol's headers do not announce: twelve requests a second apart drew a 429 with
>   `Retry-After: 37`. Requests are now 8 s apart (a scan takes about 2.5 minutes). A 429 asking for 90 s or less is
>   waited out once; a longer one, or a second, ends the scan. Under half the circles answered keeps the last file;
>   from half up, the file says which circles were not scanned.
> - **The grid.** Pointy hexagons in a spherical Lambert azimuthal equal-area plane centred where EPSG:3035 is (52° N
>   10° E), so every cell has the same area (`hexgrid.py`, tested: there and back, area kept, centre and corners).
> - **Each aircraft once.** The circles overlap, and God's Eye View deduplicates only within one answer. Aircraft are
>   joined across the scan by address, keeping the freshest report (tested: a degraded aircraft heard twice cannot beat
>   the one-aircraft discount).
> - **Measured on a night scan** (01:29 UTC; 12 circles before the burst limit). 308 records gave 226 qualifying
>   aircraft and 17 degraded.
>   - The degraded aircraft were along north-eastern Turkey's coast and Georgia, and near the Syrian border, both
>     areas of long-reported interference. That is a **real positive**, kept as a fixture
>     (`tests/fixtures/adsblol/black-sea-east-…`: 8 of 22 aircraft degraded).
>   - Ground vehicles and towers (`adsb_icao_nt`, categories C0 and C2) are 10 of 13 records over the Baltic at night.
>     They are never evidence, and `aircraft.json` will leave them out.
>   - Sparsity at night: the median cell held one qualifying aircraft at every edge tried (25, 50, 75 and 100 km).
> - **Settled 2026-11-23 (was open, blocking stage 4's bands and words):** the cell size. `EDGE_KM = 50` was
>   provisional until a daytime scan decided it by the rule below: it is now 75 km. The words say "one scan at
>   HH:MM". The night sample was committed first, marked partial; the day scan replaced it.
> - **The rule for the daytime scan, written 2026-11-23 before the scan was looked at:**
>   - One live scan, binned offline from its saved answers at 25, 50, 75 and 100 km, the edges tried at night.
>   - The edge is the smallest of these at which the median occupied cell holds at least `TOO_FEW` qualifying aircraft.
>     The black-sea-east fixture must still give at least one cell above low at that edge, or the edge is refused.
>   - If no edge passes, the edge stays 50 km and the words say how sparse one scan is. Gathering aircraft across scans
>     stays open: one scan cannot check it, so it is not built from this scan.
>   - `TOO_FEW` stays 3. The scan does not set it; the formula does. Under 3 aircraft, a cell can leave low only if
>     every one of its aircraft is degraded, and with one it cannot leave low at all.
>   - A scan with fewer than 18 answered circles is reported as partial, and the rule is applied to what answered.
> - **The daytime scan, 2026-11-23 11:12 UTC, and what the rule gave.** A first try at 11:10 stopped after 4 circles
>   on a failed name lookup (`[Errno -3] Temporary failure in name resolution`). The second answered all 18, so
>   adsb.lol had 22 requests that day. 3,227 records, 2,707 qualifying aircraft, 86 degraded. Binned offline from
>   the saved answers:
>
>   | Edge | Median aircraft per occupied cell | Cells under 3 aircraft |
>   |---|---|---|
>   | 25 km | 1 | 85 % |
>   | 50 km | 2 | 57 % |
>   | 75 km | 4 | 38 % |
>   | 100 km | 6 | 26 % |
>
>   - The smallest edge whose median reaches `TOO_FEW` (3) is **75 km**, and the black-sea-east fixture still gives
>     two high cells there. So `EDGE_KM = 75` (cells of about 14,600 km²), `TOO_FEW` stays 3, and the classifier is
>     unchanged. The samples (`gnss.json` 103,418 B, `aircraft.json` 172,753 B) are this scan, and the e2e
>     fixture's cells were rebuilt at 75 km.
>   - At 75 km: 477 cells, 458 low, 9 medium, 10 high. Eight high cells run from the Gulf of Finland and Estonia
>     over the Baltic and Poland to Romania (2 to 8 aircraft each), and five aircraft in four of them carry
>     `gpsOkBefore`. The two high cells in Germany (Frankfurt, 41 aircraft, 6 degraded; north of Berlin, 7, 2) hold
>     only NACp 0 among their degraded aircraft, and the medium cells (England, Scotland, the Netherlands, northern
>     Germany, Bavaria) mix NACp 0 with NIC 3 to 6. Those are read as avionics more likely than jamming and are not
>     called positives (SOURCES.md).
>   - **Written down, not decided:** 58 of the 86 degraded aircraft report NACp 0, accuracy unknown. Jammed
>     aircraft report it and so do avionics that give no figure. Whether a cell made only of NACp 0 should be set
>     apart (a fourth state, or a word on the card) needs more than one scan; GEV's rule is kept until then.
>   - Gathering aircraft across scans stays open, not built: one scan cannot check it.
> - **Python review** found no CRITICAL or HIGH issue. Its findings were fixed in the next commit:
>   - (MEDIUM) One record with a list or object for its type or version stopped the whole feed. It is now skipped.
>   - (MEDIUM) Reports of the same aircraft from two circles were compared by age within their own answers. They are
>     now compared by when they were reported (the answer's time less the age).
>   - (MEDIUM) A scan cut short could replace a fuller file. The hot areas' circles are now asked first. A shorter
>     scan does not replace a file under six hours old that covered more circles, and the file lists the circles it
>     scanned.
>   - (MEDIUM) Answer times are now held to 15 minutes old, 5 minutes ahead, and 10 minutes from first to last. A time
>     without a zone is refused plainly.
>   - (MEDIUM) A GPS-loss position anywhere on Earth became a cell. Positions farther than the reach plus 50 km from
>     every circle are now left out.
>   - (LOW) `Retry-After` is read only as whole ASCII seconds. The CLI's words now say 8 s, and `--keep` with
>     `--saved` warns. The publish check now checks each cell's id, types and place.
>   - (LOW, written down) A cell across ±180° would draw wrongly, but no cell can reach there now that positions are
>     bounded to the circles.
> - **`aircraft.json`, built 2026-11-23** from the same answers (`aircraft.py`; the command writes both files, each
>   kept if refused). Airborne only, without emitter set C, each aircraft once with its newest report, as columns:
>   id, callsign, type, altitude, ground speed, track, position, report time (seconds from the scan's start) and the
>   position's source. No registration. The publish check checks every column. The job's hold of a fuller file went
>   from six hours to two (under its three between runs), so the page's six-hour keep never meets a held-back scan.
> - **Its review** found no CRITICAL or HIGH issue. Fixed: both files are now held back together, so they always come
>   from one scan. Positions are to 3 decimals (about 110 m). Aircraft whose owners asked not to be shown (PIA, LADD)
>   and military ones are left out of the picture, though they still count in the map. A missing barometric altitude
>   is said to mean not known to be in the air. The publish check fails with its own words on wrong types, and
>   `--at` without `--saved` warns.

### Stage 4: air traffic and the map on the globe

- Two families, lazy, each with its switch in the Layers drawer:
  - aircraft as small marks turned to their track, still, with the age sentence;
  - the map's hexagons in the shared uncertainty ink.
- Cards:
  - an aircraft: callsign, type, altitude, speed, position age;
  - a cell: the counts, the band, the measured words first and the interpretation second.
- The point card's Galileo line names a medium or high cell under the place.
- The clock shows the scan's span: outside it, the families say "Nothing at this time".

> **Built 2026-11-23, mechanics and first words; the words wait on the cell size.**
> - **The map** (`web/src/gnss/`): one ground primitive for every cell, built in Cesium's workers, in the band's ink
>   (`style.ts`: `--bad` for high, `--warn` for medium, a faint white for low, fainter for a low cell with too few
>   aircraft, `TOO_FEW = 3`, kept by the daytime scan's rule). The fade follows the shared rule in eight steps, so
>   the cells' colours change a handful of times in six hours. A click is matched to a cell by the job's own grid, ported to TypeScript
>   and checked against the job's numbers (`hexgrid.ts`), not by picking. Marks on top always win, and only a red or
>   amber cell takes a click from the place's card, whose card then offers "This place's card".
> - **The aircraft** (`web/src/aircraft/`): one billboard each, an aircraft's outline turned to its track or a dot,
>   all faded together over the job's three hours. Where each is on screen is worked out again only when the camera
>   has moved. The card says what its own report said, in feet and metres and knots and km/h, where the position came
>   from, and how far it would have flown since: the mark is where it was heard.
> - **Both** load on their switch from this site (no new host), and both have links (`#/?cell=…`, `#/?aircraft=…`)
>   that turn their family on. They register their spans, so the clock says when there is nothing at its time. The
>   wiring lives in `globe/useAir.tsx`. The point card's Galileo line names a red or amber cell under the place, at the
>   clock's time, while the map is on.
> - **Landing JS** 4,416,845 bytes (37,555 under the budget) with both families.
> - **Settled 2026-11-23 (was open):** the cell size and `TOO_FEW` from the daytime scan: 75 km and 3, by larger
>   cells rather than gathering across scans, so the scan record, the span and "one scan at" are unchanged. The
>   layer row's area now says "about 14,600 km²" (it had 6,500 written in).
> - **React and security reviews** found no CRITICAL or HIGH issue. Fixed:
>   - (MEDIUM) The Galileo line read the layer's fade, which is set after render. The cell under a place is now
>     worked out from the clock during render, in the chunk (`cellAtTime`).
>   - (MEDIUM) A card reached by Back with its switch off said nothing of it. It now says so, with a button that
>     turns the family on.
>   - (MEDIUM) The loading text was said twice, by the row and by the plate. Only the row says it now.
>   - (MEDIUM) A cell's ring was only range-checked. The page and the publish check now require six distinct
>     corners within one and a half edges of its middle, an id of the scan's size, and a band and share that agree
>     with its counts, the band worked out from the unrounded share on both sides (2 of 51 aircraft is 1.96 %, written
>     2.0, and low: banding the written figure would have refused the whole file); a sweep of every count up to 160
>     aircraft pins it on both sides. A layer Cesium refuses at once is said as a failure; a failure in its
>     asynchronous build is not caught there, which the checks above are meant to make unreachable.
>   - (LOW) A scan more than an hour from its file's "true at" is refused by the page and the publish check
>     (`feeds/scanTime.ts`); the job writes them equal, and a file kept back is kept whole, not restamped.
>   - (MEDIUM) The page refused files the publish check let through (over 5,000 cells, a cell with no aircraft, the
>     scan's time and seconds). The check now refuses them too, and a page-side test reads the job's samples.
>   - (LOW) The Galileo line has a button to the cell's counts, so the card opens by keyboard. The aircraft's screen
>     positions are worked out again when the canvas changes size. The render hold is let go after 20 s even if the
>     cells never build. Geometry comes from
>     `@cesium/core`.
>   - (LOW, written down) Both layers are rebuilt on every switch, as the ships' is. `useAir` returns new objects
>     each render; nothing memoises on them.

### Stage 5: links and words

- About's privacy section and sources.
- `SOURCES.md` and `THIRD_PARTY_NOTICES.md` (the ported modules).

### Verification

- `make check` and the full Playwright suite.
- Screenshots at four sizes: ships with a card and its ring, following with a trail, the aircraft still, the map with
  a cell's card.
- Code, React, accessibility and security reviews, including the new host's control.
- A live run: Baltic ships from Digitraffic in the browser, and one scan from this machine (twenty requests, within
  the day's 500).

### Before stage 3 (the advisor's review, 2026-11-23)

Three claims behind the air half are not yet measured, so stage 3 starts with them:

- **Coverage.** Place the circles' centres, compute what they cover against a stated box, and keep quota headroom for
  retries: 480 of 500 leaves none. Twenty circles of 250 nautical miles cover about 11 million km² after overlap,
  roughly Europe alone, not its neighbours too.
- **Sparsity.** GEV fills its cells over a rolling 30 minutes of the views a visitor looks at. One scan an hour is one
  instant. With the one-aircraft discount, a cell needs two degraded aircraft at once to leave "low". Bin a daytime
  scan into the cells and look at the counts. Then choose: gather distinct aircraft across scans, or use larger
  cells. Either way the window goes into the words. *(Settled 2026-11-23: larger cells, 75 km, by the daytime
  scan; see stage 3's notes.)*
- **A real positive.** The only sample had no degraded aircraft. One request over a known hot area (the eastern
  Baltic or the eastern Mediterranean) gives a real fixture. GEV's `gpsOkBefore` flag, the heavy-jamming case, is
  kept in the classifier.

The aircraft still is the least conservative choice of this phase, so `gnss.json` and the map are built first, and
`aircraft.json` and its family come in a last commit of their own, which can be cut cleanly.

## Default choices

- **Aircraft over Europe from adsb.lol** (ODbL), instead of none. OpenSky fails its gate, and the master plan's
  fallback dropped aircraft.
- **The published aircraft and map files are offered under ODbL 1.0**, as share-alike requires of a derived
  database. The site's code stays MIT.
- **Hexagons on the job's own grid** of about H3 resolution 4's size, not H3 itself: no new dependency. A cell's
  shape differs from gpsjam.org's, though the bands and the classifier are the same.
- **The scan covers eighteen circles every three hours** (144 of the 500 requests a day allowed without a key; hourly
  would be 432). A key (free, by request or by feeding the network) would allow more, but it would be a secret in the
  job and an account under a personal account.
- **The aircraft picture leaves out military aircraft** and those whose owners asked not to be shown (PIA, LADD),
  though all of them still count, unnamed, in the interference map. It keeps no registration, and positions are
  rounded to about 110 m.
- **Police, rescue and other state aircraft are shown** when they broadcast publicly and adsb.lol does not flag them
  as military: the night sample has HUMMEL2, an EC145 over Dortmund at 1,450 ft (by its callsign, likely a state police
  helicopter). The picture is one to three hours old when seen, so it shows no operation as it happens. Leaving them
  out would need a list of callsigns or owners kept by hand.
- **The job names itself generically** to adsb.lol (`globe-feed-job/1.0`). The older feeds send
  `eoatlas-feeds/0.1`, which names the package; that could change to a generic name too.
- **Ships silent for over an hour are not drawn.**
- **The ships' switch asks Digitraffic about once a minute** while it is on and the tab is visible, sending a generic
  `Digitraffic-User` value and nothing about the visitor (no referrer). Once the site is public, the value could name
  it, as Digitraffic's guidance suggests.
