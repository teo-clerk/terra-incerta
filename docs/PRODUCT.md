# Product definition (draft for the author to edit and defend)

> Drafted from docs 00 and 08 and the code as it stands on 2026-11-14. The requirements are the author's; this
> page states each one with how it is verified, so a reviewer can check the claim rather than trust it.

**Terra Incerta** (working title) is a public, three-dimensional globe of Earth-observation layers, plus
estimates of its own: a field guide to the satellites that watch the Earth and to what they see. Anything on the
globe can be clicked and explained, the fleet is drawn where it really is, live events arrive as they are reported,
and each layer
the author derived carries a measured, spatially blocked statement of how far it may be trusted. **No layer is
presented as more certain, more recent or more official than its evidence.** Where the evidence is thin, the
page says "not enough evidence here" and shows nothing.

## Requirements and how each is verified

| | Requirement | Verified by | Status |
|---|---|---|---|
| R1 | Every layer states origin class, producer, licence and data date beside it | `Layer` schema rejects a layer without them (`tests/test_registry_and_orbits.py`); `e2e/globe.spec.ts` checks every card on screen | ✅ |
| R2 | Every own-model layer carries a trust panel generated from the Arena, and its numbers equal their source | schema requires `trust_panel` for `own-model`; compile fails if the panel file is missing | schema ✅; panels arrive with the real Arena (P8-M5) |
| R3 | A satellite footprint is drawn only while its elements are young enough that the drawing is within ε = 10 % of the swath; past t*, it is withdrawn with the reason | t* from SGP4 measured against ESA precise orbits (`reports/orbits/sgp4_error.json`); `orbit.test.ts` and `e2e` (jump 25 days) | ✅ measured t* = 21.1 d (capped at the oldest measured age) |
| R4 | Sensitive species are never mapped finer than their protection policy | the synthetic sensitive species is excluded from every public map (`tests/test_api_and_lab.py`) | policy test on three real listed species: P8-M6 |
| R5 | Forecasts carry issue and valid times | schema rejects a forecast without them; every card's pass list is labelled a forecast with its element epochs | ✅ |
| R6 | Abstain rather than guess: answer only if p > 1 − 1/κ | `abstention.py` and its tests; the point card abstains ("No evidence yet") in every section without evidence | κ is the author's choice, to be defended (placeholder 5) |
| R7 | No credential reaches the browser, but for one that is public by design: the ArcGIS basemap key a site may be built with | `scripts/bundle_audit.py` in CI and Pages; no ion token; the key is a repository variable, sent to Esri's imagery only, as its `token` (`web/e2e-key/`); CSP allows only registry tile hosts, Earth Search and the Sentinel-2 collection's bucket path; a test checks every registry host and every host the page fetches from against the CSP | ✅ |
| R8 | A place leaves the browser only when the visitor asks, rounded to ~1 km or coarser, and is logged no finer | passes are computed in the browser; the live picture is searched only after a button press, for a box about 20 km across snapped to 0.05° (`stac.test.ts`; `sentinel2.spec.ts` checks nothing reaches Earth Search or the bucket before the press); once given, the consent covers later places for the visit, the privacy line says so, and "Stop sending places" withdraws it; the API's log rounding is read back in `tests/test_api_and_lab.py` | ✅ |
| R9 | The page is usable without a pointer and readable as text | the Layers, Events, Satellites and Places drawers are the keyboard path to everything on the globe; cards are plain text and take focus when they open; colours always come with a word or a shape (layer keys, event glyphs, pass statuses) | keyboard ✅ (e2e); full screen-reader pass at launch |
| R10 | A live event is shown no newer than its last report, with who reported it | feed guards and wording in `events/*.test.ts`; a pin appears only once the clock reaches its first report and a track is drawn only up to the clock; the card says "last reported … ago" and names the source; a failed feed says so with a retry (`e2e`) | ✅ |

## What the visitor can do today

The globe fills the window, lit by the real sun, with names, borders and coastlines on it. From far away it shows
the newest day of NASA VIIRS true colour on the day side and the 2016 city lights on the night side; zoom in and
the 10 m Sentinel-2 mosaic takes over, and the "now showing" plate always names what is on screen and its date.
Tilt it (3D) and the ground stands up from elevation data. A first visit is met by a guided tour of the page's own
controls in five short steps, which can be skipped and replayed from About, and then by three doors: places worth a
look, the visitor's own next pass, and today's event.

**Everything is clickable, and every card reads first in two plain sentences.** "How it works" (the physics, the
numbers, the instrument) and "How sure" (data date, resolution, orbit-data age, caveat, source) open one tap
deeper. A **satellite** (the Sentinels and the NASA, NOAA and USGS satellites whose data make the layers, 19 in all)
says what it is for, its live height, speed and orbit, when it next passes over the chosen place, and can be
ridden along with. A **point** anywhere gives its height above sea level, the value of the layer under the cursor,
who photographs it next, and on request the newest clear Sentinel-2 picture of it, streamed onto the globe at 10 m: the browser asks Earth Search for the last 90 days of scenes, judges each by its own cloud mask over the place (neighbouring tiles of one pass, even in two UTM zones, are joined into one picture, and a box over the 180° meridian is asked for on both sides), reads only the byte ranges it needs from the 260 MB true-colour file, and inflates and projects them in background threads; the card says when it was taken, how clear it is, and how many bytes it cost. The same scene can be seen three ways, computed in the browser from its bands: true colour, vegetation (NDVI, with clouds hatched rather than guessed under) and infrared (shortwave infrared, which shows burn scars and hot lava and sees through smoke); a key plate on the globe reads the value under the cursor from bytes already streamed, and the card gives it at the point. A wider view asks for a box 60 km across instead of 20. An **event** (a storm, fire, iceberg or
eruption from NASA EONET; an earthquake of M 4.5 or more from USGS) says what is happening, when it was last
reported and by whom; "See it from orbit" flies there and sets the clock to early afternoon local time on the day
of the report, when the daily pictures are taken, with the layer that shows it. A **fire** can also be seen at 10 m
before and after: the newest clear Sentinel-2 picture since it was first reported and one from before it on the
same tile, side by side under a divider the visitor drags (or moves with the arrow keys), or as burn severity (the
drop in burn ratio, in Key and Benson's classes) with the burned area counted over the box. A volcano gets its
newest clear picture in infrared, sea ice in true colour; a storm or a quake gets none, and the card says why.

**Four drawers** list what the globe holds: science layers (fires, smoke and haze, sea temperature and its anomaly,
rain, sea ice, snow, land cover, each with a key and its date, and a reading under the cursor), the live events by
kind, the fleet, and eleven **places worth a look** (Campi Flegrei, Etna, Venice, Mont Blanc, Everest, the Aral
Sea, the Eye of the Sahara, the Nile delta at night, Palm Jumeirah, Salar de Uyuni, Rondônia), each opened at an
angle that shows its shape, with its layer and time of day and a line on what to look for. A search box finds any
of ~7,000 named places without sending what is typed.

**The clock** drives everything at once: the satellites, the coverage they paint (yellow where a camera saw the
ground in daylight, white where a radar did), the daily layers and the events. Drag it back up to 30 days and last
week's storms, fires and quakes return in order; run it forward and the passes count down, until the orbit data is
too old to say and the passes are withdrawn with the reason (R3). On a phone the card is a bottom sheet, and every
flight lands its target above the sheet rather than under it.

The Lab has seven toys, one per derivation. The Arena page shows all 14 rows on the planted world, marked as such.

## What is not claimed

No real-data own-model layer is shown yet. The Arena numbers are synthetic and say so on the page. Frame time
meets the launch budget on the author's integrated GPU with 3D relief and an overlay on (median 16.6 ms, the 60 Hz
cap; p95 21–23 ms against a 33.3 ms budget, `reports/frame_time.json`); it has not been measured on a phone. The live
10 m picture has been, in emulation only (every thread slowed ×4, `reports/s2_render.json`): frames stay at 16.7 ms
p50 while its tiles stream in, apart from the globe compiling its shader once the picture is laid.
