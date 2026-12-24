# Phase 6 of the fusion: evidence stories

The planning pass for phase 6 of `docs/plans/2026-11-fusion.md`, written 2026-11-22 after phase 5 was verified
(`20284a6`).

**How this phase starts.** As with phases 2 to 5, this pass is committed first and the work goes ahead on `fusion` with conservative defaults, listed under "Default choices". Phases 2 to 5 are built and verified; moving `main`, publishing and the public repository stay separate decisions.

## What a visitor gains

- **Today's story, told.** When the landing invitation offers a wildfire or a storm, it also offers "Play the
  story". This is a short guided scene in chapters. Each chapter moves the camera, sets the clock and switches on
  what shows the evidence. It says in a sentence what is seen, where that comes from, and how sure it is.
- **The wildfire story.**
  1. Where and when NASA's event tracker first reported the fire.
  2. The heat that satellites detected there in the last day.
  3. Before and after at 10 m. This chapter stops and asks first, as the card does, unless the visitor has already
     agreed this visit.
  4. How badly it burned, by class, with the limits of that measure.
- **The storm story.** The storm's track from its first point, its forecast and cone in the shared uncertainty ink,
  the clouds over it at the newest frame, and the wind around it.
- **The satellite story.** One orbit ridden with Sentinel-2, its swath painted beneath, ending with when it next
  images the visitor's chosen place.
- **Control.** Play, pause, previous and next chapter, the chapter ticks, and Escape to stop. With reduced motion,
  cuts replace flights. When a story ends, everything the visitor had is given back: their switches, the clock's
  time, whether it was playing, its speed, and their look.

## Gates, checked before building

| Gate | Result (2026-11-22) |
|---|---|
| Landing room | 4,768 bytes are left under the landing budget. The player, its kernel and the story builders are a lazy chunk. The landing code needs a button, a lazy import and the wiring, about 1–2 kB. **Room:** the body of "What is watching this place?" is about 12.6 kB minified of its own code (esbuild, with React, satellite.js, the catalogue and `lib` left out). It renders only after the section is opened. Loading it on opening, with the summary line staying in the landing chunk, frees about 12 kB. Confirmed only by `landing.spec`'s measured bytes after stage 0. |
| GEV's director kernel | `src/director/timeline.js` (126 lines) and `camera.js` (59), MIT. They import only each other and are ported with their tests (`timeline.test.mjs`, `camera.test.mjs`, `director-dateline-seek.test.mjs`). Two behaviours change: `shot.durationSec \|\| 4` makes a 0-second flight last 4 s, and the progress divides by a total of 0. Reduced-motion cuts need both changed, each pinned by a test and noted in the ledger. GEV's `clock.js` (a playback timer) is not taken: the site's clock stays the only clock, and the player's timer is injected so tests do not wait on wall-clock time. |
| `GlobeView.tsx` | 762 lines against the 800 limit. The player's wiring does not fit. `holdAt`, `seeFromOrbit` and `seeScene` move into a hook first, with today's behaviour pinned by the existing e2e. |
| Giving back what the visitor had | The measured look already draws its layer over the visitor's own switches without changing them (`drawnSwitches(chosen, held)`): when the hold ends, the visitor's switches are as they were. Stories use the same mechanism, generalised from one held layer to a set. The wind and the families are or-ed with the visitor's own flags, never written over them. The clock's time, play state and speed are recorded at the start and restored at the end. |
| Subjects today | An open EONET wildfire first reported five or more days ago (Wildfire 201W, Perry, Mississippi, reported 13 Nov). FIRMS sample: 14,091 detections. GDACS: XAVIER-26, with 20 track points, 5 forecast points and a cone, at 167.6° W, inside GOES-West's band, so NASA's clouds cover it without a press. NHC: no storm active. |
| How far back the clock goes | At least 30 days before the oldest element's epoch (`useGlobeScene.ts`). A story fire at least 5 days old fits, but `holdAt` clamps silently to the window. So the builder checks the window and each family's span: no chapter may trigger "Nothing at this time", and the text names the time actually shown. |
| Asking a new host | Stories never list a row that must be asked first (the Meteosat rows). The validator refuses them, with a test against `layers.json`. |
| 10 m pictures | Consent is per visit (the card's press). A story's 10 m chapter stops only if the visitor has not agreed. An e2e checks that unattended play to the end sends nothing to Element 84. A chapter whose pair is not found says so and moves on. |

## Departures from the roadmap

- **Stories are built, not written.** The roadmap's "story files in the repo" would name events that are gone a
  week later. A story here is a builder for a kind of subject (a wildfire, a storm, a satellite), given today's
  subject from the feeds already loaded, and checked by the same validator a file would be.
- **GEV's scene format is not taken.** It has camera, look and layers, but no time, text, source or confidence. The
  chapter format below adds them. Only the seek and camera kernel is ported.
- **No authoring tool, sharing panel or data packs** (GEV's `authoring.js`, `sharing/`, `packs/`).

## How it is built

### A chapter

```ts
type Chapter = {
  title: string;                        // "Where it started"
  text: string;                         // one or two sentences, at most 500 UTF-16 units
  camera: Pose | { ride: number };      // a pose (lat, lon, alt, heading, pitch), or ride a satellite (NORAD id)
  clock: { atMs: number; speed?: number } | "keep";
  layers: readonly string[];            // registry rows, drawn over the visitor's switches
  wind?: boolean;
  families?: readonly ("fires" | "cyclones" | "launches" | "perimeters")[];
  picture?: "pair" | "severity";        // the event's 10 m pictures; asks first unless agreed
  source: readonly string[];            // registry row ids, feed names, "eonet", "sentinel2": all must resolve
  confidence: "reported" | "measured" | "estimated" | "forecast";
  flightSec: number;                    // 0 is a cut
  holdSec: number;
};
```

`checkStory(story, registry)` refuses:
- an unknown source or layer, or a row that must be asked first;
- text over 500 UTF-16 units;
- durations outside 0–20 s, or more than 8 chapters;
- a clock time outside the clock's window or outside each named family's span.

Every builder's output is checked before it plays, and in tests against the committed samples.

### The player

A lazy chunk, `web/src/stories/`. GlobeView passes it a director: functions for the clock, the drawn layer set, the
wind and families flags, the camera, the event's picture, and the give-back.

- **Timeline.** GEV's `sceneSeekState` turns the story's elapsed time into the chapter, its phase (flight or hold)
  and the camera pose. The pose is set each frame under a `story` hold of the render governor.
- **Ride chapters.** A ride chapter uses `trackedEntity` (the ride-along), and the player does not drive the camera
  then.
- **Pausing.** The visitor dragging the globe pauses the story.
- **The panel.** A glass panel above the clock (a sheet on phones) shows the chapter's title, text, source line and
  confidence, the chapter ticks, play/pause, previous/next, and the elapsed time.
- **Keyboard.** Space plays and pauses, the arrows change chapter, and Escape ends the story and gives everything
  back.
- **Reduced motion.** Flights become cuts, and the text cross-fades.
- **Testing.** A test hook steps chapters (`__eoatlas.story`).

### Stage 0: seams and rules (nothing visible changes)

- **Landing room.** The watching section's body becomes a lazy chunk, loaded when the section first opens. It gets
  its own `ErrorBoundary` with the reload remedy. Gate: `landing.spec`'s bytes.
- **The hold hook.** `holdAt`, `seeFromOrbit` and `seeScene` move from `GlobeView.tsx` to `globe/useHolds.ts`.
- **Many held layers.** `drawnSwitches(layers, chosen, held)` takes a set. Tests first:
  - a story's layers are drawn over the visitor's switches;
  - an overlay of the visitor's in the same group is hidden while the story's shows, and back after;
  - the measured look's hold still behaves as today.
- **The rules.** `stories/format.ts` (the chapter type and `checkStory`) and `stories/timeline.ts` and
  `stories/camera.ts`, ported from GEV with their tests rewritten for vitest. A 0-second flight is a cut; a total
  of 0 is progress 0, never NaN. PORTING ledger rows.

> **Built 2026-11-22.**
> - **Landing room** (`ec9c682`). The watching section's body is a chunk of 12.6 kB, loaded when the section first
>   opens. Its live region stays mounted in the shell, visually hidden; the body shows the same words in place,
>   hidden from screen readers. Landing JavaScript 4,449,632 → 4,438,028 bytes (16,372 under). e2e: a body that fails
>   to arrive says so in the card, with a reload.
> - **Holds.** `setClock`, `stepDay`, `holdAt`, `seeFromOrbit` and `seeScene` moved, unchanged, to
>   `globe/useHolds.ts`. `GlobeView.tsx` is 704 lines.
> - **A story's layers.** `drawnSwitches(layers, chosen, held, story)` draws only the story's overlays, and its
>   daily picture if it names one, over the visitor's switches, which come back unchanged. The measured look's hold
>   is as before. vitest.
> - **The rules.** `stories/format.ts` (`storyProblems`), `stories/camera.ts` and `stories/timeline.ts`, ported with
>   their tests, and their PORTING rows.
> - **Checks.** `make check` green (551 py, 903 vitest). Playwright 117 of 118: the one failure was
>   `watching.spec:21`, a load flake that passed 3/3 alone.

### Stage 1: the player, with the wildfire story's first chapters

The player and its panel, the give-back, the keyboard, reduced motion and the test hook. The invitation offers
"Play the story" beside "Take me there" when today's story is a wildfire. The wildfire builder's chapters at this
stage:
- where and when (EONET's first report; the true-colour day of that report when the clock reaches it);
- the heat seen from orbit (FIRMS detections within 10 km of the fire's reports in the last 24 h, or a sentence
  saying there are none).

e2e (fixtures, injected time):
- play, pause, next and previous;
- Escape gives back switches, clock and speed;
- a drag pauses;
- reduced motion cuts, and one test allows motion.

> **Built 2026-11-22.**
> - **The player** is a chunk of its own (`stories/StoryPlayer.tsx`, 15.7 kB), loaded on "Play the story". It builds
>   the story once its data is in (the fire file, the clock's window), checks it with `storyProblems`, and either
>   plays it or says why it can't. A reducer (`playback.ts`) moves it; the frame loop, each chapter's entry (its
>   layers, wind, families and clock, set once per entry), the camera's flight, the drag that pauses and the keys are
>   `usePlayback.ts`; the panel is `StoryPanel.tsx`. "Which chapter" is one rule, shared by the seek and the playback
>   (`chapterAt`). A tick moves the story at most a quarter of a second, so a tab in the background skips no chapter.
> - **The camera.** A chapter's flight starts from where the camera is when the chapter starts; a flight paused half
>   way goes on from the camera's place. A chapter entered while paused, and every chapter with reduced motion, is a
>   cut. The globe draws under a `story` hold of the render governor while it plays.
> - **Giving back** (`globe/useStory.ts`). The clock's time, speed and running are recorded at the press and given
>   back at the end, moved on by the time that passed if it was running. The story's layers are drawn over the
>   visitor's switches (`useImagery`'s new `story` argument), its wind and fire detections or-ed with theirs
>   (`useFires`'s `storyWants` and `storyShows`), and their look is set aside by derivation, never switched off.
> - **Ends.** Escape (first in the page's Escape chain), the close button, Done, or a card or drawer opening. A drag or
>   the wheel on the globe pauses. Space plays and pauses while the globe or nothing has the focus; the arrows step
>   chapters there and in the panel. The focus goes to the story when it starts and back to the globe when it ends.
> - **The wildfire story's chapters.** Where EONET first reported it, over that day's true colour (or the earliest
>   day the clock reaches, said so). Then the heat FIRMS detected within 10 km of its latest report in the file's 24
>   hours, by the sensors that saw it, or a sentence saying there was none; left out, with a note, if the file did not
>   load. Both look from high enough that VIIRS true colour is drawn whole (2,000 and 1,500 km, twice its 700 km
>   `min_view_km` or more; a test reads the registry). The first build looked from 900 km, where the e2e showed the
>   picture was mostly the Sentinel-2 mosaic under it.
> - **Words.** The panel names each source (a registry row by its title, a feed or EONET by who made it) and how sure
>   the chapter is ("Reported as an agency reported it, not measured here."). The page's own live region, mounted
>   before the chunk arrives, announces each chapter.
> - **Test hook.** `__eoatlas.story()`, `storyAct()` and `drawnRows()` (the registry rows drawn now).
> - **Review** (React reviewer, on the diff). Fixed:
>   - with the fire file already loaded the panel took the focus from the play button, so Space did nothing (an e2e
>     now plays with the file loaded);
>   - the story could be built before the clock's window was set; it now waits for the window unless no satellite
>     sets one;
>   - a player that fails shows "End the story", which gives everything back, instead of only a reload;
>   - the look keys wait while a story plays;
>   - "Gathering…" and a refusal are said by the page's live region.
>
>   Written down, not fixed:
>   - a chapter entered straight from a flight that had not quite landed (a hold of 0 s) starts from a pose a frame
>     short of it;
>   - the same chapter's words are not announced again on Play again;
>   - the visitor can still move the clock during a story (the next chapter or the end sets it again);
>   - the controls are 38 px, like the clock's and the zoom's.
> - **A test's race, found on the way.** `watching.spec:21` read the first pass's name, then clicked the first pass. The
>   list is worked out again as the clock runs, so under load the click opened another satellite's card. It now
>   clicks the pass it named. This was the "load flake" of stage 0 and phase 5.
> - **Checks.** vitest 918 (+30 since stage 0: playback, timeline boundaries, the builder, the words). New
>   `e2e/stories.spec.ts`, 8 tests:
>   - play, the chapter bar, the keys, pause and play, the end;
>   - Escape gives back the switches, the clock's time and its pause;
>   - a running clock is given back moved on;
>   - a drag pauses, and a drawer ends it;
>   - with the file loaded, the play button has the focus;
>   - reduced motion cuts, and allowed motion flies;
>   - a quake offers no story;
>   - Take me there is unchanged.
>
>   Full Playwright 125 of 126 before the race fix, the one failure being that race. Landing JavaScript 4,443,252
>   bytes, 11,148 under the budget; the story's wiring is 5.2 kB.

### Stage 2: the wildfire story's 10 m chapters

Before and after (the split), then burn severity with the burned area per class and the card's limits as the text.
The chapter stops and asks unless the visitor agreed this visit. Declining skips to the end. A pair not found says so
and moves on.

e2e:
- unattended play to the end sends nothing to Element 84;
- agreeing shows the split and the planted burnt square as "high";
- declining ends the story with nothing sent.

> **Built 2026-11-22.**
> - **Two chapters** after the heat, over the box the fire's card searches (around the latest report):
>   - "Before and after, at 10 m": the pair side by side in infrared, the divider on the globe, the clock held at the
>     picture after so both are drawn;
>   - "How badly it burned": burn severity alone, the burned area by class, and the card's limits as the text
>     (Landsat's thresholds, the season, smoke the mask calls cloud, a floor and not a ceiling).
> - **The question.** A 10 m chapter asks in the card's own words (moved to `pairAskText` in `sentinel2/words.ts`, so
>   the two cannot drift), plus a sentence that the yes lasts the visit as the card's does. "Show the pictures" gives
>   the card's yes without the card's first flight (the chapter has its own camera); "End the story here" ends the
>   story and gives everything back.
> - **A gate, not a pause** (`stories/gate.ts`). The chapter's time stands still while it waits for the yes, then the
>   search, then (severity) the count; the visitor's play or pause is left alone, so Play cannot walk past the
>   question and a paused story does not start again by itself. A count that cannot start (pictures without
>   severity's bands) is not waited for. The globe's `story` hold is released while it waits.
> - **Once agreed**, the panel says what the chapter sends, as the card does after its yes, with Stop sending places
>   (which brings the question back). That line shows whether the yes was given in the story or earlier on a card.
> - **Words** (`stories/picturePart.ts`, `pictureWords.ts`). The finding comes first, then the method and its limits:
>   the two pictures with their dates and clear shares, which view is drawn if infrared is missing, the card's
>   sentences for no pair (moved to `pairNoneText`), a failure with Try again, the burned area by class from
>   `severity.ts`, and a note when the clock cannot reach the picture after. The live region says the chapter's text
>   and what it sends once a visit, then only what changed (`usePictureChapter.ts`).
> - **Framing.** The camera looks straight down where the whole box shows beside the panel: left of it on a wide
>   screen, above it on a phone (`fitInBand` in `globe/framing.ts`, measured in `stories/cameraPose.ts` as "Fly in"
>   measures the card). On a phone the panel takes at most 46 % of the globe's height and its words scroll; while it
>   asks (no picture yet) it may rise to below the clock. The first build framed the box on the whole canvas, and the
>   phone screenshots showed the panel covering the picture it described.
> - **How the plan's words were read.**
>   - "Unattended play to the end sends nothing": left alone, the story stops at the question and never reaches its
>     end by itself; the e2e checks that its time stands still there and nothing is sent.
>   - "Declining skips to the end": declining ends the story, as the plan's e2e says. Next also passes a question
>     unanswered, sending nothing.
> - **Reviews** (React reviewer, twice). Fixed after the first:
>   - severity waited forever for pictures without its bands;
>   - an earlier yes on a card sent the box with nothing said in the story;
>   - Previous then Next showed the old pair for one render (`usePair` now drops a run when its place or yes goes);
>   - the live region lost the chapter's own text;
>   - a card's ask still waiting could fly the camera mid-story;
>   - no Try again after a failure;
>   - the severity colours were shown twice on a wide screen;
>   - severity said nothing when its picture after was hidden.
>
>   After the second: the pair chapter claimed the infrared bands were missing for one render after Previous from
>   severity, the chapter text was said twice when the yes was already given, and the colours showed for a severity
>   not drawn. All fixed, with tests.
>
>   Written down, not fixed:
>   - Previous from the pair chapter to the heat drops the pictures, and coming back searches again (within the yes,
>     charged to the visit's allowance);
>   - Try again also shows when the visit's allowance is spent, where it cannot help;
>   - restarting the same chapter says nothing new to the live region (the same words);
>   - the framing is measured when the story is built, so a window resized mid-story is not framed again;
>   - on a phone, "End the story here" needs a short scroll under the question.
> - **Checks.**
>   - vitest 942 (+24: the gate, the picture part, the words, the band fit, the builder).
>   - New e2e in `sentinel2.spec.ts`:
>     - left at the question, the time stands still and nothing is sent; ending there sends nothing;
>     - agreed, the same two searches as the card's with the same box, the split under 60 km with the clock at the
>       picture after, then severity paints the square High and says the area by class;
>     - Stop sending places brings the question back, takes the pictures away, and sends nothing on return.
>   - `stories.spec.ts` updated for four chapters.
>   - Screenshots at 1440×900 and 390×844 of the question, the pair and severity, looked at.
>   - `make check` (551 pytest, 942 vitest) and the full Playwright suite, 129 of 129. Landing JavaScript 4,445,557
>     bytes, 8,843 under the budget (the shared words cost 2.3 kB); the player chunk is 23.6 kB.
> - **A test that failed in the evening, found on the way.** `looks.spec`'s first test waited for a fifth of the frame
>   to be lit. The landing globe shows today's lighting, and at 20:24 UTC the home view was mostly night (1,036 lit
>   pixels of the 1,152 needed), so it failed at the last commit too. It now waits for Cesium's own `tilesLoaded`
>   (a new `__eoatlas.tilesLoaded()`) and two reads that agree, with a small floor against a blank canvas.

### Stage 3: the storm story

From NHC first, else GDACS:
- the track stepped point by point along the clock;
- the forecast and cone in the uncertainty ink;
- the clouds at the newest frame, if a NASA disc covers its longitude (else a sentence instead);
- the wind around it.

The invitation offers it when today's story is a storm. e2e from the XAVIER-26 sample.

> **Built 2026-11-22.**
> - **The builder** (`stories/stormStory.ts`, pure). It finds the storm's record in the cyclone files by the cards' own
>   rule (its name in the storm's title, its last position within 500 km, `events/match.ts`), NHC before GDACS, then
>   the nearer of two. Four chapters:
>   - "Its track so far": the clock stepped through the record's positions inside the clock's window, from the second
>     (so the chapter opens on a stretch of line, not one point); who placed it, how many times, its class at first
>     and last, its strongest winds;
>   - "Where it may go": the clock at the forecast's issue, the dashed line and the cone in the uncertainty ink, with
>     the cone's "about two times in three";
>   - "Its clouds now": the clouds row at its newest frame, from the disc that sees the storm, and how old its last
>     position is;
>   - "The wind around it": the wind on, and which way it turns in that hemisphere, with the grid's limits.
>
>   With no record it says where NASA's tracker last placed the storm ("Where it is"), then the clouds and the wind,
>   with a note saying why the rest is missing. Notes also say when the files did not load, when fewer than two
>   positions are within the clock's reach, and when the forecast was issued outside it or there is none.
> - **A stepped clock** (`format.ts`): a chapter's clock may hold `steps`, times landed on in turn over its hold (at
>   most 80, rising, the first at the clock's time, all in the window, each with the family's data). The step follows
>   the story's own time, so pause, Previous and the chapter bar hold it, and the clock's tick puts it back if the
>   visitor's own clock controls move it, whether the story plays or is paused.
> - **Which disc sees it** (`stories/clouds.ts`): GOES-East, GOES-West or Himawari, from the one registry row, judged
>   by the angle from the satellite's sub-point (at most 65°). Over Europe, Africa and the Indian Ocean only Meteosat
>   sees it, so the chapter says so in a sentence and draws nothing (Meteosat rows stay out of stories).
> - **The cyclone family** is fetched when the story is pressed (nothing at landing), drawn during its chapters
>   whatever the visitor's switch, and hidden again at the end. A cyclone that is an EONET storm hid its own mark for
>   the storm's; it now hides it only from the storm's first report on, since before that there is no EONET mark, and
>   the track's first steps had no mark at their head.
> - **Framing.** `viewOver` frames any box beside the panel (the 10 m box became one case of it); the track's box is
>   unwrapped across the date line.
> - **The invitation** offers "Play the story" for a storm as for a wildfire.
> - **Review** (React reviewer). Fixed: the visitor's clock play could carry a stepped chapter off its step, playing
>   or paused (found again by the e2e); the clouds chapter's time was not kept inside the clock's window, which would
>   refuse the whole story; the note said there was no forecast when it was issued out of reach; a last position
>   stamped ahead of now read "ago"; "at the end of its track" with no track; longitudes past 180° in the disc and the
>   sentence; the first of two same-named records rather than the nearer; a long EONET title could pass 500
>   characters; `playStory` treated any other kind as a wildfire. The reviewer's "more than 80 steps or out of order"
>   cannot happen: a file's track is refused unless it holds at most 80 points in rising time (`cyclone.ts`).
>
>   Written down, not fixed:
>   - the story draws every cyclone in the files, so another storm's track and cone show in the same chapters;
>   - if the visitor's forecast switch is on and events are shown, the cyclones stay drawn after the story (as the
>     fires do);
>   - with reduced motion the track still steps about every two seconds (a cut each time, never a flight).
> - **Checks.**
>   - vitest 957 (+15: the steps' rules and `stepAt`, the discs, the builder).
>   - New e2e in `stories.spec.ts`: XAVIER-26 as GDACS's file has it, on an EONET storm of its name. Nothing is fetched
>     before the press and GDACS's file once after; the clock lands only on the track's times, in order, with the
>     cyclone's own mark at the head before EONET's first report; the clock's play cannot move it, playing or paused;
>     the forecast and cone at the issue time; GOES-West's clouds; the wind's plate; all gone after Escape. A storm with
>     no record tells where NASA placed it and why the rest is missing. A new `__eoatlas.cyclonesDrawn()`.
>   - Screenshots at 1440×900 and 390×844 of every chapter, looked at.
>   - `make check` (551 pytest, 957 vitest). The full Playwright suite: 130 of 131; the one failure,
>     `globe.spec`'s card-and-drawer leave test, waits for a class that lasts a few hundred milliseconds and passed
>     4 of 4 alone and 45 of 45 in its own file. Landing JavaScript 4,446,566 bytes, 7,834 under the budget; the player
>     chunk is 31.2 kB.

### Stage 4: the satellite story

From a satellite's card, "Ride one orbit": the clock at 60× for one orbital period, the swath painted, then where and
when it next images the visitor's chosen place (or says it has no place to look for). Sentinel-2 first; any curated
imaging satellite with a swath can be ridden. e2e with injected time.

> **Built 2026-11-22.**
> - **The builder** (`stories/satelliteStory.ts`, pure). Two chapters:
>   - "One orbit": the camera rides the satellite (Cesium's tracked entity, as "Ride along") while the clock sweeps
>     one whole orbital period from the clock's time at the press, in 20 seconds (about 300 times faster). Its height,
>     period and speed-up, what the paint beneath shows (a camera's strip only where the sun is up, a radar's day and
>     night), and the age of the orbit data it is forecast from;
>   - "Next over <place>": the camera over the place the card names, the clock swept through the eight minutes around
>     its next pass, in the card's own words (`departures.ts`: the time and why it may miss); a pass under way says
>     "now"; no pass, or no row, says so in the card's words, the clock left where the orbit ended.
>
>   Notes say when the ride had to start earlier (the clock's window ends within an orbit), when the orbit data runs out
>   during the orbit, and when the clock cannot reach the next pass (told, not shown).
> - **A sweeping clock** (`format.ts`): a chapter's clock may hold `untilMs`, swept to from its time over the hold
>   (forward, inside the window, at most 3,600 times, never with steps or a speed). Like steps it follows the story's
>   own time, written straight to the clock each frame without re-rendering the page (the panels' clock samples it), and
>   the clock's tick puts it back if the visitor's clock controls move it. Once the story has ended nothing holds it.
> - **The ride** is taken for each visit of a ride chapter and let go when it is left (Next, Previous, the chapter bar,
>   the end), before the next chapter reads where the camera is; only the story's own ride is let go.
> - **Reduced motion** keeps the camera still over where the orbit starts, the whole disc beside the panel: tilted past
>   straight down as the landing view is (`discBeside` in `cameraPose.ts`), since looking straight down puts the
>   Earth's centre in the canvas's middle, under a phone's panel.
> - **The card** offers "Ride one orbit" for a satellite that images, has a strip and is drawn at the clock's time.
>   The card and any drawer close as it starts (either would end a story); the card does not come back at the end.
>   While the story plays the strips and names are drawn as with the card open.
> - **How the plan's words were read.**
>   - "The clock at 60× for one orbital period": a chapter lasts at most 20 seconds, so 60× would take five chapters.
>     One chapter sweeps the whole orbit at about 300× and says so.
>   - "The visitor's chosen place": the place the satellite's card names, as its "Next time … images" list does
>     (ESA ESRIN until the visitor chooses one, "your location" for their own). "Says it has no place to look for"
>     became saying when it has no pass there, or its passes are not known.
>   - "e2e with injected time": the ride starts at the clock's time at the press, which the test fixes by pausing the
>     clock, so its assertions need no particular hour.
> - **Review** (React reviewer). Fixed: retired and commissioning satellites were offered a ride with a strip they do
>   not paint; a drawer open beside the card ended the story the moment it started; in development (StrictMode) the ride
>   was taken and let go at once; a tick between the story's end and its unmount could put the story's time back; the
>   reduced-motion frame lost the satellite within a sixth of an orbit; a long place name could refuse the story; an
>   orbit past the window's end refused the story; a pass under way read "next"; the ride let go of whatever was
>   tracked, not only its own.
>
>   Written down, not fixed:
>   - every satellite's strips and names show during the story, not only the one ridden (as with its card open);
>   - a double click that lets go of the ride leaves the chapter playing with the camera free;
>   - the card's Back trail is lost when the story starts.
> - **Checks.**
>   - vitest 969 (+12: the sweep's rules and `sweepAt`, the builder's chapters, notes and words).
>   - New `e2e/satellite-story.spec.ts`:
>     - the card closes; the clock moves about 300 of its seconds per second of the story's, and holds paused, even
>       against the clock's own play; the strips show during the story and go with it; the next pass is in the card's
>       words; the clock is given back;
>     - with motion allowed the camera rides `sat-60989` and lets go for the next chapter's pose (a cut, within 5 % of
>       its height), takes it again on return, and lets go at the end;
>     - with a drawer open beside the card the story still starts;
>     - a retired satellite and one with no strip offer no ride.
>   - Screenshots at 1440×900 and 390×844 of the ride, the still view and the pass, looked at (the first still view
>     sat behind the phone's panel; `discBeside` came from that).
>   - `make check` (551 pytest, 969 vitest) and the full Playwright suite, 136 of 136. Landing JavaScript 4,447,571
>     bytes, 6,829 under the budget; the player chunk is 36.3 kB.

### Stage 5: links and words

- A story in the address (`#/?story=wildfire:EONET_…`). It plays from a link and says so when its subject is gone.
- About and SOURCES.md.

> **Built 2026-11-22.**
> - **Story links** (`globe/storyLink.ts`, `globe/useStoryLink.ts`):
>   - `#/?story=wildfire:eonet-…`, `storm:eonet-…` or `satellite:<NORAD>`, parsed strictly (anything malformed is
>     ignored);
>   - while a story plays with no card asked for, the address names it (written again if a card link that found
>     nothing put the page's own back), and when the story ends the address is the page's own;
>   - a link plays once its data is in: NASA's recent events for a wildfire or a storm (while that feed has failed the
>     link waits and says so), the satellites' file for a satellite (ridden from the clock's time, over the place the
>     page has, as from its card);
>   - pasted into an open page it wins: the card, the drawer and a story playing make way;
>   - a link still waiting when the visitor opens a card or a drawer, or starts a story, is dropped: their act wins;
>   - a gone subject is said where a story would play and in the page's live region ("This link's story can't be
>     told: NASA's event tracker no longer lists the wildfire it was about (EONET_9999)", or that the event is not a
>     wildfire or a storm, that the satellite is not imaging or its orbit data too old, that the satellites' orbit data
>     did not load); Close or Escape dismisses it, and the address is cleared, so a reload does not repeat it.
>
>   A story link names an event or a satellite, never the visitor's place. The invitation is not offered over a linked
>   story or its words.
> - **About** (privacy) says what a wildfire story's 10 m chapter sends, that its yes is the card's for the visit and its
>   "Stop sending places" ends it, that a story left at its question sends nothing, that the storm and satellite stories
>   send no place, and that the address names the story, never the visitor's place. **SOURCES.md** has the phase's
>   addendum (no new source or host, the disc geometry, the record match, the orbit's period, the links).
> - **Review** (React reviewer). Fixed:
>   - a story link pasted over a card started the story, which the open card ended at once, and lost the card's
>     address;
>   - a link waiting on a slow feed later replaced a story the visitor had chosen;
>   - the words could show over a story playing or a drawer;
>   - a failed feed held a link silently with the invitation hidden, and every feed was waited on rather than the one
>     the story needs;
>   - the address lost the story's link while it still played;
>   - the words were wrong for a listed event that is not a story's kind and for a satellites' file that failed;
>   - the words' live region was mounted with its text (now the page's own region), Close dropped the focus, and
>     Escape did not dismiss them;
>   - `selection.ts` no longer pulls in the orbit code.
>
>   Written down, not fixed: a gone link clears the address, so a satellite that could be ridden later is not retried
>   on reload; Back or Forward to the story's own address restarts it.
> - **Checks.**
>   - vitest 972 (+3: parsing and writing links, the words).
>   - New `e2e/story-links.spec.ts` (8):
>     - a storm and a satellite play from their links, with the address naming them, and the page's own after;
>     - gone links say why, clear the address, and close;
>     - a satellite that cannot be ridden says so, and a malformed link is ignored;
>     - a story link pasted over a card wins, and a gone link pasted during a story ends it and says why;
>     - a wildfire link waits, saying so, while NASA's events have not answered.
>   - `make check` (551 pytest, 972 vitest) and the full Playwright suite: 143 of 144. The one failure,
>     `looks.spec:78`, timed out waiting 60 seconds for a still globe under the run's load, and passed 15 of 15 alone.
>     Landing JavaScript 4,451,481 bytes, 2,919 under the budget (the link code and the words cost 3.9 kB).

### Verification

`make check` and the full Playwright suite.

Screenshots at four sizes:
- each story's chapters;
- the panel;
- the ask chapter;
- reduced motion.

Reviews (code, React, accessibility, security), including the panel's focus and live region. A live run of the
wildfire story on the archive's real pictures.

> **Done 2026-11-22/23.**
> - **Screenshots** at 1440×900, 1232×640 (2×), 768×1024 (2×) and 390×844 (3×): the invitation, each chapter of the
>   three stories, the ask chapter, the still satellite view (reduced motion, the tests' default) and a gone link; after
>   the fixes, the heat and ask chapters again at 1440×900, 1232×640, 768×1024, 390×844, 375×548, 360×560 and 568×320
>   (all looked at). Found and fixed: on a phone the 10 m question's buttons were below the fold of its long disclosure.
>   The question now comes under the chapter's title, before its explanation, and its buttons stay in sight at the foot
>   of the words while what is sent scrolls beneath them (after it in reading order). The first short-window fix caught
>   ordinary phones with their browser's bars showing (375×548, 360×560) and scrolled the controls away: in a short
>   window the controls now stay pinned at the panel's foot, the question's buttons just above them. An asking panel on
>   a phone is never smaller than the usual 46 %.
> - **Live run** (the built site, the real feeds and archive; today's story was Wildfire 201W, Perry, Mississippi,
>   EONET_26464): nothing reached Element 84 before "Show the pictures"; the pair was found in 11–13 s (9 and 22 Nov,
>   100 % and 94 % clear), 3.9 MB in 42 requests on the desktop, 1.2 MB in 26 on the phone; 34 km² burned (moderate-high
>   1.5, moderate-low 6.4, low 26); no page errors. Found and fixed: on the desktop the story frames the box beside its
>   panel, so the divider, starting mid-globe, left the whole box on the "before" side and the picture after did not
>   show. Until the visitor moves it, the divider now runs through the box's middle on screen each time the camera comes
>   to rest (`sentinel2/split.ts` `startShare`, `SplitHandle.tsx`), for the card too. Seen again live: both pictures.
> - **Security review**: no CRITICAL or HIGH. Fixed: the cyclone files' words (name, title, agency, countries, severity)
>   are cleaned of control and direction-override characters at decode, as EONET's titles are; the test hook's comment
>   says when it is set up. About now says a yes given on a card covers a story's 10 m chapter too. Written down: the
>   story's yes outlives the story, as the card's does (the same visit-wide rule); after a story ends, "Stop sending
>   places" is on the next card opened, not on screen.
> - **Accessibility review** (WCAG 2.2 AA): two HIGH, both fixed. In a short window (a phone on its side, a page zoomed to
>   400 %) the capped panel squeezed the words to nothing: below 440 px high (600 px on a phone) the whole panel scrolls.
>   The scrolling words had no tab stop in every browser: they are now a labelled region with one. Fixed MEDIUMs: moving
>   into the words pauses the story; focus inside the words is kept across a chapter change (on the new words, or the play
>   button); focus rings are no longer cut by the scroller; a 10 m chapter's words are said once; pausing, playing and
>   the end are said; unplayed chapter ticks reach over 3:1. Fixed LOWs: the player takes focus on arrival only if the
>   visitor has not put it elsewhere; "Loading the story." is said; the globe's label and `aria-keyshortcuts` name the
>   story's keys. Clean: Escape in the search list and the clock popover is marked handled.
> - **Code review**: the React reviewer reviewed each stage's code and these fixes (the phase is React and TypeScript
>   only); no separate general code review ran.
> - **React review** of these fixes: one HIGH, fixed. Putting focus back on the words could pause the story at every
>   chapter (a mouse click on Play that a browser does not focus, as Safari does, left the words marked as held): a
>   restore never pauses, and a blur to nowhere forgets the words unless they were taken away. Fixed MEDIUMs: the divider
>   no longer follows a box behind the Earth; whether the visitor moved it is kept per globe from the pictures' laying,
>   not guessed from the value 0.5; the cyclone files' longer words keep up to the 200 characters the file may hold (a
>   name, 80); the end is said when reached with Next while paused. Written down: the divider snaps to the box's middle
>   when the visitor pauses a drag of the globe (until they move it; card and story alike); a control or format character
>   inside a cyclone name becomes a space (real names are plain).
> - **Checks**: `make check` (551 pytest, 976 vitest) and the full Playwright suite. `globe.spec:165`, which opens
>   every layer's card in turn, failed in three full runs (stage 3 and twice here) at card 23 of 25: not stuck, but out
>   of its 90 s under the run's load (27 s alone). It now has 180 s. New e2e: the
>   words' focus and pause, the phone's ask buttons in sight, 568×320 and 320×256 windows, the divider through the box
>   (card and story), a focus put back never pausing (it fails with the fix taken out), the controls and the question
>   in sight at 375×548. The last full run (load average about 38) passed 146 of 150. Three of the failures
>   (`looks.spec:78`, `looks.spec:107`, `frames.spec:80`) passed alone. The fourth, `frames.spec:55`, was the
>   test's own: just after midnight UTC the newest frame is yesterday's, and the key rightly names its date, which the
>   test's pattern did not allow. It now does. Landing JavaScript 4,452,274 bytes, 2,126 under the budget.
> - **Written down, not fixed**:
>   - At 320×256 the landing invitation has no room and is not seen (the calm shell's layout, phase 1); a story link
>     still plays there.
>   - On a phone held sideways (568×320) the panel shows its title and controls only; the words and the 10 m question
>     scroll between them.
>   - Under reduced motion the satellite story's clock still sweeps and the storm's steps every ~2 s; pause stops both
>     (2.2.2 met, 2.3.3 AAA not).
>   - Pressing the current chapter's tick, or a status repeated word for word, is not said again.
>   - Hovering the words does not pause the story (focus does).

## Default choices

- **The invitation keeps "Take me there" beside "Play the story".** One flies and opens the card as today; the other
  tells the story.
- **Stories set no styled look, and the visitor's look is set aside while one plays.** It comes back at the end.
- **Meteosat rows stay out of stories**, so a story never makes the browser ask a new host.
- **Stories are built from today's subjects, not written as files.** A written story of a past fire could be added
  later.
- **The satellite story is offered from a satellite's card, not the invitation.** The invitation stays one of
  today's events or sights.
- **A story plays at once when "Play the story" is pressed**, since that press is the visitor's.
- **At its end a story keeps its last chapter on screen**, with Play again and Done, rather than snapping the clock
  and the layers back at once. What the visitor had comes back on Done, Escape, the close button, or a card or drawer
  opening.
- **Opening a card or a drawer ends a story; a drag only pauses it.** Clicking the globe opens a card, so it ends the
  story too.
- **A 10 m chapter's yes is the card's, for the whole visit.** Given in the story, places and fires opened afterwards
  look for their pictures too; given earlier on a card, the story's chapters search without asking again, and say
  what they send, with Stop sending places beside it.
- **The pair chapter shows the two pictures in infrared**, where burned ground stands out, not true colour.
- **Ending at the question ends the whole story** and gives everything back, rather than skipping to its last chapter.
- **A 10 m chapter puts its finding before its method**: the dates or the burned area first, then how it was made.
- **On a phone the story's panel takes at most 46 % of the globe's height** and its words scroll, so the pictures show
  above it; while a chapter asks, the panel may rise to below the clock.
- **A storm's track is stepped from its second position**, so its chapter opens on a stretch of line, not one point.
- **The visitor's clock controls cannot move a stepped chapter's clock**: the step comes back at once. The controls
  stay usable rather than being turned off while a track plays.
- **A storm over Europe, Africa or the Indian Ocean gets a sentence in place of its clouds**, because only Meteosat
  sees it there and Meteosat rows stay out of stories.
- **A storm with no record in the cyclone files is still told**, from NASA's report, its clouds and the wind, with a
  note saying why the track and forecast are missing.
- **A cyclone that is an EONET storm shows its own mark before the storm's first report**, everywhere on the globe,
  not only in stories, since there is no other mark then.
- **One orbit is swept in one 20-second chapter, at about 300 times**, rather than at 60 times over five chapters.
- **The ride starts at the clock's time when "Ride one orbit" is pressed**, not at today's, so a visitor looking at
  another day rides that day.
- **The satellite's card closes when its story starts and does not come back at the end.**
- **While the satellite story plays, every satellite's strips and names show**, as with its card open, not only the
  one ridden.
- **With reduced motion the camera stays still over the whole disc** while the clock still sweeps the orbit.
- **"Ride one orbit" is offered only for a satellite that images and is drawn at the clock's time**: not a retired
  one, one in commissioning, or one whose orbit data is past its age limit.
- **The pass told is over the place the card names**: ESA ESRIN until the visitor chooses a place.
- **A story link pasted into an open page wins** over an open card, drawer or story; a link still waiting loses to
  the visitor's own act.
- **A gone link clears the address**, so a reload does not repeat its words.
- **A satellite's story from a link is told over the place the page has** (ESA ESRIN unless the link's page chose
  one); the link does not carry a place.
- **The divider starts through the box's middle on screen** and follows it while the camera comes to rest, until the
  visitor moves it (card and story alike).
- **Below 440 px high (600 px on a phone) the whole story panel scrolls**, rather than only its words.
- **Moving into a chapter's words pauses the story**, a Tab through them or a tap on them too, so they are not
  replaced while read.
- **A yes given on a card lets a story's 10 m chapter search without asking again** (the visit-wide yes; the chapter
  says what it sent and offers "Stop sending places"). The plan's "a story stops and asks before any 10 m picture" is
  read as: it asks unless the visitor has already said yes this visit. A stricter story-only yes is a small change.
- **On a 10 m chapter the question comes before the chapter's explanation**, under its title.
