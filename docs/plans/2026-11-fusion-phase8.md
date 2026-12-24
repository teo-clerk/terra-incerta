# Phase 8 of the fusion: ground level

The planning pass for phase 8 of `docs/plans/2026-11-fusion.md`, written 2026-11-23. It was written while phase 7's
last open item (the cell size, which waits for a daytime scan) was still pending.

**How this phase starts.** As with phases 2 to 7, this pass is committed first and the work goes ahead on `fusion` with conservative defaults, listed under "Default choices".

The master plan puts one gate before anything else: **a privacy review before anything is built**, with no face or
plate processing. That review is below, and every stage follows it.

Phases 2 to 7 are built and verified; moving `main`, publishing and the public repository stay separate decisions.

## What a visitor gains

- **Finland's road cameras.** A switch draws about 800 Fintraffic road weather cameras as small marks.
  - A camera's card shows its newest picture, the time the server says it was taken ("taken at 03:04 UTC, 6 minutes
    ago"), and the road it watches. Each view the camera turns to has its own tab.
  - These cameras are there to show road and weather conditions, and the pictures say so. A picture is taken every
    10 minutes; nothing moves.
- **Street-level photos near a point.** In the point card, a press finds Panoramax photos that look at the point.
  - Each photo shows when it was taken, who took it, its licence and its instance (the Panoramax server that holds
    it), with a larger view and a link to the photo on its instance.
  - Panoramax is a federation of open street-photo servers. Its own catalogue answers browsers, so no job is needed.
- **"What is watching this place?" grows.** The point card names the nearest road camera within 15 km ("Road
  camera 3 km away: Road 51, Inkoo") and opens its card. This comes from the job's file, so no request is made for it.

## Gates, checked before building

| Gate | Result (2026-11-23) |
|---|---|
| **Privacy review** | **Done; see the next section.** It decides the order: no host is asked before a press that names it, the point is sent to Panoramax only by a press for that point, no picture is stored or republished by the site or its job, and no image is processed. A security reviewer read the review cold (no CRITICAL finding; three HIGH, all about Panoramax's pictures: the exact host and path, a check in code as well as the CSP, and dated terms), and its findings are folded in. |
| Fintraffic road cameras (Digitraffic) | **Passes.** It is the same open service and licence as the ships: CC BY 4.0, credited "Source: Fintraffic / digitraffic.fi, license CC 4.0 BY". `tie.digitraffic.fi/api/weathercam/v1/stations` returned 810 stations and 2,283 directions ("presets"), 465 kB, with `access-control-allow-origin: *`. The list names each station like `kt51_Inkoo` (road 51, Inkoo): 798 of the 810 names follow that pattern, the rest are free text. Road, municipality and each view's name are only in a station's own details, one request per station, which a job should not make 810 times. So the file takes the road and place from the name and numbers the views ("View 1 of 3"); the picture itself is captioned by the camera. One picture (`weathercam.digitraffic.fi/C0150301.jpg`) was a 1280×720 JPEG of 264 kB, taken every 600 s, with `Last-Modified` and `access-control-allow-origin: *`. In the one sample looked at, the camera shows a road from a pole, and no face or plate can be read; at 1280×720 a plate may be readable at some angles, so this is checked again on the live run. |
| Panoramax | **Passes, with a rule about instances.** The federation's catalogue (`api.panoramax.xyz/api/search`) answers browsers (it echoes the `Origin`). Asked with `place_position` and `place_distance`, it returns photos that look at a point, each with its heading. Each photo names its licence (`etalab-2.0` from IGN, `CC-BY-SA-4.0` from OSM France and others), its authors (`providers`) and its instance (a `via` link). Its pictures come from the instance's own host, so six sample boxes across Europe gave five picture hosts: IGN's storage, `panoramax.openstreetmap.fr`, `panoramax.mapcomplete.org`, `panoramax.openstreetmap.es`, and one person's server. IGN's photos are served from `https://panoramax-storage-public-fast.s3.gra.perf.cloud.ovh.net`, a host named after its storage bucket (so not shared with other buckets): the thumbnail and the screen-sized `sd` under `/derivates/`, the full `hd` under `/main-pictures/`. A thumbnail (27 kB) came straight from it, with no redirect. |
| Faces and plates | **Only where an instance's terms say so.** IGN's terms (`panoramax.ign.fr/api/pages/terms-of-service/fr`, read 2026-11-23) say: "Les photos envoyées à Panoramax peuvent comporter des visages et des plaques d'immatriculation. Ces données personnelles sont automatiquement floutées lors de l'envoi et préalablement à leur diffusion." OSM France's terms (English and French, read the same day) say nothing about blurring. So **a photo is shown on the page only when its instance's terms say photos are blurred before publication**. Today that means IGN. The site cannot check any one photo; it relies on what the terms say, and each allow-list entry keeps the terms' address, the date read and the quote, to be read again at each phase's review. Any other photo appears as a line (date, authors, licence, instance) with a link to view it on its instance, and its picture is not loaded. The site does no face or plate processing of its own, as the master plan requires. |
| 3D projection of a camera | **Not done.** Digitraffic's pictures can be read by the browser, but the service gives only a direction code ("towards Inkoo"), not the camera's heading, tilt or field of view, so a picture could not be laid in the scene where it belongs. A picture stays a picture in a card. |
| Other camera networks | **Not taken.** God's Eye View also reads cameras in Toronto, Washington State, London (TfL JamCams), Ontario (511), Norway and Japan. Their terms have not been read for this site, so the master plan's rule ("only from agencies whose terms allow it") keeps them out of this phase. |
| Landing room | 37,555 bytes are left under the landing budget. Both families are lazy chunks. The landing page gains only one switch row in the (already lazy) Layers drawer, and the point card (already lazy) gains its sections. |
| `GlobeView.tsx` | 796 lines against the 800 limit. The cameras' wiring goes into a hook (`globe/useGround.tsx`), as the air families' went into `useAir.tsx`. |

## The privacy review

**Who sees what, and when.** Nothing in this phase is contacted by the landing page; `landing.spec` keeps its list of
hosts unchanged.

| Host | Asked when | Sees |
|---|---|---|
| This site (`data/feeds/cameras.json`) | The cameras' switch is turned on, or a link names a camera | The visitor's IP address, as for any file of the site |
| `weathercam.digitraffic.fi` | A camera's card opens (its first direction), or another direction's tab is chosen | The IP address, the time, this site's address (no referrer path: `referrerPolicy: "no-referrer"`), and which camera and direction is being looked at. No cookie; `credentials: "omit"`. The switch's row says this before it is turned on, as the ships' row does. |
| `api.panoramax.xyz` | The point card's "Find street photos" press, once per press | The IP address and **the point itself**, rounded to about 10 m (4 decimals), with the search's 40 m reach: it learns the 40 m around the point. This is the first time a clicked point is sent to anyone but the 10 m pictures' catalogue, so it gets its own press with its own words, not a remembered consent: "This sends this point to Panoramax's catalogue (api.panoramax.xyz), which sees it, with 40 m around it, and your IP address." Who runs the catalogue's servers (a host or a CDN) is not known here. |
| `panoramax-storage-public-fast.s3.gra.perf.cloud.ovh.net/derivates/` (IGN's photos) | After that press, for each photo shown (`thumb`), and for the one opened (`sd`); `hd` is never loaded | The IP address and which photo, which says roughly where the visitor is looking. CSP `img-src` names this host with its `/derivates/` path, so no other path or host can load. |
| Digitraffic's map, a photo's page on its instance | Only when the visitor follows the link | A normal visit to another site, which this site cannot vouch for. Links open with `rel="noopener noreferrer"`, so no address of this site is sent. |
| `tie.digitraffic.fi` | Never by the browser: the job reads the camera list | – |

The site adds no `preconnect` or `dns-prefetch` for these hosts; a test keeps it so. Pictures and answers are fetched
with `cache: "no-store"`, so the browser's cache does not keep them either.

**People in the pictures.**

- Road cameras watch roads from poles for road and weather conditions. They are published openly by the agency that
  runs them. The site shows the newest picture only, and keeps none: there is no archive, no time-lapse, and no
  enlargement beyond the picture's own size.
- Street photos are shown on the page only from instances whose terms say faces and plates are blurred before
  publication (see the gate). Where blurring failed, a face or plate could still show. The site does not blur, detect
  or recognise anything. Nobody can upload to the site; the instances accept uploads, which is where that risk lies.
- A photo's credit names its authors because the licence asks for it: a display name only, cut to 60 characters,
  printable text, shown as text and never as a link. The site does not store it. It shows no other photos by the
  same author, no sequence (a photographer's trail) and no "more by this author".
- The job never downloads a picture. `cameras.json` lists the cameras (id, name, road, place, views) and nothing
  else.

**Visitor data.** Nothing is stored about the visitor. The press is not remembered across visits. Links name a camera
(`#/?camera=C01503`), not a photo search, so a shared link sends nothing to Panoramax until its reader presses.

**Abuse.** The site adds no tracking, no search by person or vehicle, no archive and no alert, and shows one picture
at a time. A camera's card shows the newest picture when it opens and does not refresh itself on a timer (watching
one camera on a timer would be a way to follow a vehicle); a press loads the newest again. The nearby-camera line is
by the clicked place, never by the visitor's own position.

## Stages

Each stage ends with typecheck, the unit tests and the affected e2e green, then a local commit on `fusion`.

### Stage 0: the review and the room (nothing visible changes)

- This plan and its privacy review.
- `globe/useGround.tsx` takes the camera wiring GlobeView will need, so that GlobeView stays under 800 lines.
- `landing.spec` keeps the landing page's hosts as they are.

### Stage 1: the cameras' file (a job)

- `eoatlas feeds cameras` reads `tie.digitraffic.fi/api/weathercam/v1/stations` (one request, generic
  `Digitraffic-User`, gzip) and writes `cameras.json`.
  - Columns: `id`, `name` (the place, from the station's name), `road` (its number, from the name, or none), `lat`,
    `lon` (4 decimals), `views` (the preset ids in collection, in order).
  - Only stations that are `GATHERING` and have a view in collection are kept; names starting "TEST" are left out.
  - Ids are checked (`^C\d{5}$`, presets `^C\d{7}$`); names are limited in length and to printable text.
- A `make cameras-feed` target, a committed sample, a schema test, and the publish check: each column typed, places
  inside Finland's box, ids unique, file under 1 MB.
- `feeds.yml` runs it with the other feeds. The list changes rarely, so a failed run keeps the last file.
  `pages.yml` lays it over the site.
- SOURCES.md: the source, the licence and what is kept.

> **Built 2026-11-23.** `src/eoatlas/feeds/cameras.py`, `eoatlas feeds cameras`, `make cameras-feed`, the step in
> `feeds.yml`, the lay list in `pages.yml`, and the publish check with its mutation tests. The sample is the real list
> (808 cameras, 2,264 views, 65 kB); a live run gave the same. The road and place come from the name (798 of 810
> names follow the pattern), so the views are numbered on the page.

### Stage 2: the cameras on the globe

- `web/src/cameras/`, a lazy chunk:
  - `file.ts`, which checks the file as the publish check does;
  - `layer.ts`, a BillboardCollection of small camera glyphs in a new ink `--ink-camera`, picked like ships;
  - `words.ts`;
  - `CameraCard.tsx`;
  - `useCameras.ts`.
- The switch row "Road cameras in Finland" says, before it is turned on: "Opening a camera asks
  weathercam.digitraffic.fi for its picture."
- The card:
  - It fetches the view's picture (`credentials: "omit"`, `referrerPolicy: "no-referrer"`, `cache: "no-store"`, a
    1 MB cap enforced while the body streams, `image/jpeg` and the JPEG's opening bytes both required), decodes it,
    and shows it from a blob URL that is revoked when the card closes or the tab changes. Changing tabs aborts the
    fetch before.
  - The picture's address is built only from a preset id the file's check has passed (`^C\d{7}$`).
  - It reads `Last-Modified` for "taken at …, N minutes ago", as the server says. A missing or unreadable value is
    unknown; a time ahead of now is treated as now; a picture older than an hour says so first.
  - One tab per view; only the chosen view is asked. No timer refreshes it; "Newest picture" asks again.
  - The credit, and a link to the camera on Digitraffic's own map.
  - Its failure states: a picture that does not come, is too large or is not a JPEG is said, with a retry.
- Links `#/?camera=C01503` turn the family on and fly there.
- The CSP adds `weathercam.digitraffic.fi` to `connect-src`. `img-src` already allows `blob:`.
- "What is watching this place?": the nearest camera within 15 km, from the file and only while the family is
  loaded. Otherwise it offers "Road cameras nearby?" to turn them on.
- e2e: no request before the switch; the card's picture and time from a routed fixture; the direction tabs; a failed
  picture; the link; the camera line in the point card.

> **Built 2026-11-23.** `web/src/cameras/` (file, picture, words, layer, card, plate, row, hook, chunk), wired through
> `globe/useJobFamilies.tsx`: the air families' hook, renamed and widened rather than a new `useGround.tsx`, so that
> GlobeView fell to 795 lines. The picture is read by `ships/request.ts`'s capped reader (now shared, as bytes),
> with the same generic `Digitraffic-User` (dropped later on 2026-11-23: the picture host refuses a preflight, so the
> picture is now a simple request with no header of its own). The CSP adds `weathercam.digitraffic.fi` to `connect-src` only;
> `landing.spec` checks that no picture can load as an image source, that the host is not contacted at landing, and
> that there is no `preconnect` or `dns-prefetch`. About's sources and privacy say what the card asks. e2e: 4 tests
> (`cameras.spec.ts`), the test picture drawn by the browser, so none is kept in the repository.
> - **Departures:** no link to the camera on Fintraffic's own map, since its address format was not checked; the
>   views are radio buttons (the card's existing segmented control), not tabs.
> - **Reviews** (React, security; no CRITICAL). Fixed:
>   - (HIGH) "Newest picture" and "Try again" lost the keyboard's focus as the picture area was replaced. It now stays
>     mounted, with one live region that says the new picture's time or the failure, and the button is never disabled.
>   - (MEDIUM) A blob URL could be revoked while its picture was still on screen. The last picture now stays until the
>     next replaces it, and its URL is let go only once it has left the screen.
>   - (MEDIUM) A station name with a soft hyphen or a private-use character passed the job but would have failed the
>     publish check, holding back every feed. The job now keeps only printable characters; the page drops the same
>     invisible and direction-changing ones the job does, and counts a name's length the job's way.
>   - (MEDIUM) A network refusal showed the browser's "Failed to fetch". It now reads "Digitraffic's picture host did
>     not answer."
>   - (LOW) A card opened from a shared link now waits for a press before asking Digitraffic, as the street photos'
>     search will. Ids are ASCII digits only on every side. "In Finland" is a coarse outline, not a box (Tallinn, St
>     Petersburg and Kiruna are left out). The link's target and the point's nearest camera are worked out once, not
>     on every render. About and the row say that choosing a view or "Newest picture" asks too, and "which camera and
>     view".

### Stage 3: street photos

- `web/src/streetPhotos/`, a lazy section of the point card:
  - `search.ts` asks `api.panoramax.xyz/api/search?place_position=…&place_distance=0-40&limit=12`, with
    `credentials: "omit"`, `referrerPolicy: "no-referrer"`, a 256 kB cap, and the answer checked;
  - `instances.ts`, the allow-list: an instance (its `via` address), its picture origin and path (`https`, the exact
    host, `/derivates/`), and the terms' address, the date read and the quote that says it blurs;
  - `words.ts`;
  - `StreetPhotos.tsx`.
- The press, with its words (see the privacy review), and then the results:
  - A photo is shown only when **both** its `via` names an allowed instance **and** its `thumb` and `sd` addresses
    match that entry's origin and path; the picture host is never taken from the answer. Up to six such photos, as
    thumbnails with date, authors and licence. A photo opens larger (`sd`) in the card, with "Open it on
    <instance>". `hd` is never loaded.
  - Other photos are listed as lines with a link, and their pictures are not loaded.
  - 360° photos are shown flat, with "a 360° photo, shown flat".
  - "None found within 40 m" is a result, said as such.
- The CSP adds `api.panoramax.xyz` to `connect-src` and IGN's picture host to `img-src`.
- Authors' names as the privacy review says; links with `rel="noopener noreferrer"`.
- e2e and unit tests: no request before the press; the press sends only the rounded point; thumbnails come only
  from the allowed host and path; an answer naming IGN in `via` with pictures on another host gives a line only;
  a line with a link for another instance; none found; a failed search; no `preconnect` or `dns-prefetch` link.

> **Built 2026-11-23.** `web/src/streetPhotos/` (instances, search, picture, words, the section's shell in the point
> card and its body, a 6 kB chunk loaded at the first press). Unit tests 26; e2e 3 (`streetPhotos.spec.ts`), against a
> routed catalogue whose answer is built from `streetPhotos/sample.ts` (no real person in it). The viewer's link form
> (`#focus=pic&pic=<id>`) was read from the IGN viewer's own share code.
> - **Departures:**
>   - The pictures are read with fetch (no cookie, no referrer, `no-store`, a cap, a JPEG check) and shown from blob
>     URLs, as the cameras' are, so that the browser's cache keeps none, as the privacy review says. So the CSP names
>     IGN's picture host with `/derivates/` in `connect-src`, not `img-src`; the search is named by its exact path.
>     IGN's storage answers browsers (`access-control-allow-origin: *`, checked 2026-11-23).
>   - A shown picture's address is worked out from the photo's id as IGN lays them out, and the answer's `thumb` and
>     `sd` must equal it exactly; `hd` is never read from the answer at all.
>   - One photo per pass (a sequence), the nearest: a pass takes a photo every few metres, so twelve results were
>     often one pass. A photo with a licence this site cannot name, or with no author, is a line, not a picture.
>   - Another instance's link goes to its own viewer when its `via` is a plain https origin; otherwise no link.
>   - The press stays in place after the search ("Search again", "Try again"), so the keyboard's focus does too; a
>     failed larger picture is asked again by choosing its thumbnail again.
>   - The fetch reader (`readCappedBytes`) was not moved; the photos use `lib/http.ts`'s `readAtMost`, and the
>     cameras' card and the photos share one blob-picture hook (`ui/useBlobPicture.ts`).
> - **Reviews** (React, security; no CRITICAL or HIGH). Fixed:
>   - (MEDIUM) The press's words now also name IGN's picture storage, which sees which photos are looked at.
>   - (MEDIUM) Every browser fetch whose CSP source is a path (the search, IGN's `/derivates/`, the cameras' pictures,
>     the ships' AIS path) refuses redirects (`redirect: "error"`): after a redirect, CSP no longer checks the path.
>   - (MEDIUM) A section whose chunk failed, or that stopped while drawing, said "asking" for ever and its press did
>     nothing. The error boundary is now keyed by the press and tells the section, which says so and stays usable.
>   - (MEDIUM) The thumbnails were toggle buttons that did not toggle. They are now the current one
>     (`aria-current`), and choosing the open one again asks afresh only when its larger picture failed.
>   - (MEDIUM) The current thumbnail's ring sat where the keyboard's focus ring does; it is now drawn inside the picture.
>   - (LOW) A blob URL is made and let go by one effect keyed on its picture, so none can outlive it; authors' names
>     are checked against Unicode's control, format, private, unassigned and separator classes and piled accents
>     (the source no longer holds raw invisible characters, which a tool had written in place of `\u` escapes); the
>     lists keep their semantics (`role="list"`); the larger picture has a short name, its caption the words; the
>     point card's online privacy sentence names the street photos too.
> - **Accessibility review** (WCAG 2.2 AA; no CRITICAL). Fixed:
>   - (HIGH) "Show its newest picture" went once pressed and the keyboard's focus fell to the page; it now moves to
>     the picture's own "Newest picture".
>   - (MEDIUM) The camera's live region was made anew with each view (the picture was keyed by view), so a new view's
>     words were often not heard. The picture hook now starts afresh on a new key in place, so the region stays.
>   - (MEDIUM) The current thumbnail's ring could be faint over a pale picture; it now also says "Shown larger".
>   - (MEDIUM) A press on its own line gets a 24 px target (44 px for a finger), plates' key heads too.
>   - (MEDIUM) A thumbnail's name begins with its visible caption ("8 May 2025, 3 m away"), for voice control.
>   - (LOW) A thumbnail whose picture failed says so in its name; the larger photo is named by its number and is
>     brought into view (instantly under reduced motion) without taking the focus; captions wrap.
>   - Left as they are: links opening in a new tab do not say so (as across the site); the Layers switches are
>     checkboxes, as every row's are; each plate is a labelled region, as every plate is.
> - **Written down, not fixed:** a thumbnail that is loading is a plain grey box with no busy word; the search's
>   summary is read twice in browse mode (the live region and the visible copy, as in "What is watching"); a
>   compromised catalogue could make another instance's link point at any plain https host (shown as it is, opened
>   with no referrer); the screen picture's cap is in bytes, not pixels (IGN only).

### Stage 4: links and words

- About: sources (Fintraffic road cameras; Panoramax with each instance's licence) and privacy (the table above, in
  plain words).
- SOURCES.md addendum; THIRD_PARTY_NOTICES.md (nothing ported: God's Eye View's street-level and camera code is used
  for ideas only, so PORTING.md gains no row unless a module is ported).

### Verification

- `make check`, the full Playwright suite run alone, and four-size screenshots (the camera card, the cameras on the
  globe, the street photos with a larger view).
- React, security and accessibility reviews, each finding fixed or written down.
- A live run: one real camera card, and one real Panoramax press in France, through the built site.

## Default choices

- **Finland's road cameras only.** God's Eye View's other networks wait until their terms are read.
- **Road and place from the station's name, views numbered**, rather than one request per station for their names.
- **Street photos only from instances whose terms say they blur faces and plates** (IGN today). OSM France, which
  holds most photos outside France, is a link out until its terms say so, or until explicitly enabled. Adding
  an instance is one line.
- **Panoramax gets the point only by a press for that point**, not a consent remembered for the visit as the 10 m
  pictures have.
- **A camera's picture loads when its card opens**, as a ship's details do, with the host named on the switch's row
  beforehand. It is not behind a second press.
- **No camera is laid into the 3D scene**: Digitraffic gives no heading, tilt or field of view.
- **360° photos are shown flat**, not in a viewer (a viewer would be a new dependency).
- **Added while building:**
  - **A camera card opened from a shared link waits for a press** before asking Digitraffic (a review finding);
    opened from the globe or the point card, it asks at once, as above.
  - **One street photo per pass**, the nearest. The live run near the Louvre got twelve photos, all from one pass,
    so one was shown. Asking for more (say 40, about 270 kB a press) would often find other passes; it stays at the
    planned 12.
  - **Another instance's photo links to that instance's own viewer**, named by the catalogue's answer (a plain
    https host, shown as it is, opened with no referrer).
  - **Pictures are fetched and shown from blob URLs**, so the CSP names IGN's picture path in `connect-src`, not
    `img-src`, and nothing is kept in the browser's cache.
  - **The ships' fetch (phase 7) now refuses redirects too**, as every fetch whose CSP source is a path does.
