---
name: Terra Incerta
description: A field guide to the satellites that watch the Earth, on a globe lit by today's sun, built from the signs and split-flap tiles of a concourse departures board.
colors:
  space: "#05070a"
  board: "#0d0e10"
  board-2: "#121417"
  tile: "#1c1f23"
  tile-hi: "#23272c"
  seam: "#060708"
  rule: "#2a2e33"
  flap: "#f3f0e7"
  flap-dim: "#b9b5aa"
  flap-faint: "#8f8b82"
  ink-grey: "#7d8086"
  sign: "#ffc72c"
  sign-hover: "#ffd75c"
  sign-ink: "#0d0e10"
  cancel: "#ff6a3d"
typography:
  display:
    fontFamily: "Martian Mono Variable, Martian Mono, ui-monospace, monospace"
    fontSize: "1.45rem"
    fontWeight: 600
    lineHeight: 1
    fontVariation: "'wdth' 78"
  headline:
    fontFamily: "Atkinson Hyperlegible Next Variable, Atkinson Hyperlegible Next, system-ui, sans-serif"
    fontSize: "1.35rem"
    fontWeight: 800
    lineHeight: 1.15
  sign:
    fontFamily: "Atkinson Hyperlegible Next Variable, Atkinson Hyperlegible Next, system-ui, sans-serif"
    fontSize: "1.12rem"
    fontWeight: 800
    lineHeight: 1.15
    letterSpacing: "0.005em"
  title:
    fontFamily: "Atkinson Hyperlegible Next Variable, Atkinson Hyperlegible Next, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 800
    lineHeight: 1.15
  plate:
    fontFamily: "Atkinson Hyperlegible Next Variable, Atkinson Hyperlegible Next, system-ui, sans-serif"
    fontSize: "0.86rem"
    fontWeight: 800
    lineHeight: 1.5
  body:
    fontFamily: "Atkinson Hyperlegible Next Variable, Atkinson Hyperlegible Next, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  body-small:
    fontFamily: "Atkinson Hyperlegible Next Variable, Atkinson Hyperlegible Next, system-ui, sans-serif"
    fontSize: "0.82rem"
    fontWeight: 400
    lineHeight: 1.5
  flap:
    fontFamily: "Martian Mono Variable, Martian Mono, ui-monospace, monospace"
    fontSize: "0.95rem"
    fontWeight: 600
    lineHeight: 1
    fontVariation: "'wdth' 78"
  label:
    fontFamily: "Martian Mono Variable, Martian Mono, ui-monospace, monospace"
    fontSize: "0.82rem"
    fontWeight: 600
    lineHeight: 1.5
    letterSpacing: "0.04em"
    fontVariation: "'wdth' 78"
  badge:
    fontFamily: "Martian Mono Variable, Martian Mono, ui-monospace, monospace"
    fontSize: "0.68rem"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "0.06em"
    fontVariation: "'wdth' 78"
  column-head:
    fontFamily: "Martian Mono Variable, Martian Mono, ui-monospace, monospace"
    fontSize: "0.66rem"
    fontWeight: 700
    lineHeight: 1.5
    letterSpacing: "0.12em"
    fontVariation: "'wdth' 78"
rounded:
  radius: "3px"
  tile: "2px"
  ink: "1px"
spacing:
  seam: "2px"
  s2: "8px"
  s3: "12px"
  s4: "16px"
  s5: "24px"
components:
  sign-button:
    backgroundColor: "{colors.sign}"
    textColor: "{colors.sign-ink}"
    typography: "{typography.sign}"
    rounded: "{rounded.radius}"
    padding: "14px 18px 14px 14px"
  sign-button-hover:
    backgroundColor: "{colors.sign-hover}"
  sign-button-small:
    padding: "10px 14px 10px 10px"
  tile-button:
    backgroundColor: "{colors.tile}"
    textColor: "{colors.flap}"
    typography: "{typography.label}"
    rounded: "{rounded.radius}"
    padding: "6px 10px"
  tile-button-hover:
    textColor: "{colors.sign}"
  tile-button-pressed:
    backgroundColor: "{colors.sign}"
    textColor: "{colors.sign-ink}"
  plate-button:
    backgroundColor: "{colors.board}"
    textColor: "{colors.flap}"
    typography: "{typography.plate}"
    rounded: "{rounded.radius}"
    padding: "5px 10px"
  plate-button-hover:
    textColor: "{colors.sign}"
  plate:
    backgroundColor: "{colors.board}"
    textColor: "{colors.flap}"
    rounded: "{rounded.radius}"
    padding: "7px 10px"
  card:
    backgroundColor: "{colors.board}"
    textColor: "{colors.flap}"
    rounded: "{rounded.radius}"
    padding: "{spacing.s4}"
    width: "min(410px, calc(100% - 32px))"
  drawer:
    backgroundColor: "{colors.board}"
    textColor: "{colors.flap}"
    rounded: "{rounded.radius}"
    width: "min(380px, calc(100% - 32px))"
  globe-tab:
    backgroundColor: "{colors.board}"
    textColor: "{colors.flap-dim}"
    typography: "{typography.plate}"
    height: "40px"
  globe-tab-selected:
    backgroundColor: "{colors.board-2}"
    textColor: "{colors.sign}"
  nav-link:
    textColor: "{colors.flap-dim}"
    padding: "6px 12px"
  nav-link-current:
    textColor: "{colors.sign}"
  flap-cell:
    backgroundColor: "{colors.tile}"
    textColor: "{colors.flap}"
    typography: "{typography.flap}"
    rounded: "{rounded.tile}"
    width: "1.02em"
    height: "1.5em"
  flap-cell-imaging-now:
    backgroundColor: "{colors.sign}"
    textColor: "{colors.sign-ink}"
  flap-cell-may-miss:
    textColor: "{colors.sign}"
  flap-cell-cancelled:
    textColor: "{colors.cancel}"
  flap-cell-muted:
    textColor: "{colors.flap-faint}"
  badge:
    typography: "{typography.badge}"
    rounded: "{rounded.tile}"
    padding: "2px 6px"
  badge-official:
    textColor: "{colors.flap-faint}"
  badge-own-model:
    textColor: "{colors.flap-dim}"
  badge-forecast:
    textColor: "{colors.sign}"
  badge-stale:
    textColor: "{colors.cancel}"
  badge-abstain:
    textColor: "{colors.flap-faint}"
  input:
    backgroundColor: "{colors.space}"
    textColor: "{colors.flap}"
    rounded: "{rounded.radius}"
    padding: "5px 8px"
  switch:
    backgroundColor: "{colors.tile}"
    rounded: "{rounded.tile}"
    width: "34px"
    height: "18px"
  switch-on:
    backgroundColor: "{colors.sign}"
  place-sign:
    backgroundColor: "{colors.sign}"
    textColor: "{colors.sign-ink}"
    rounded: "{rounded.radius}"
    height: "32px"
    padding: "0 12px"
  satellite-label:
    backgroundColor: "{colors.board}"
    textColor: "{colors.flap}"
    padding: "4px 6px"
  satellite-label-idle:
    textColor: "{colors.ink-grey}"
---

# Design System: Terra Incerta

## Overview

**Creative North Star: "The Concourse Departure Board", folded into a field guide**

The globe fills the window and everything on it can be clicked and explained: a satellite, a storm, a fire, a quake, any point on Earth, a place worth a look. What used to be a full-width departures board under the globe is now folded into the cards that answer those clicks, and the board's materials stay as the system's voice: a board-black housing, graphite split-flap tiles divided by a hinge seam, flap-white condensed mono characters, signal-yellow signs and selections in a hyperlegible sans, and one cancellation orange. The tone is civic and mechanical. It should read like public infrastructure that tells you the truth, including when the truth is "cancelled", "last reported three days ago" or "no evidence yet".

Every card reads first in two plain sentences for a stranger, then opens one tap deeper into "How it works" and "How sure" for someone who wants the numbers. Everything over the globe is mounted on board material, never floated on glass. Motion is mechanical: pass-strip tiles riffle when a value changes, IMAGING NOW flashes in steps the way BOARDING does, cards slide in once, and nothing fades for decoration.

Stated refusal, from the direction contract: floating dark-glass panels with neon edges. No backdrop blur, no glowing borders, no translucent cards.

**Key Characteristics:**
- Dark by use, not by default: a board in a dim hall, warm off-white characters on near-black graphite.
- Two voices: Martian Mono at 78% width for what the board prints, Atkinson Hyperlegible Next for what a sign or a person says.
- One wayfinding yellow, one cancellation orange; every status is written as a word, never only tinted.
- Split-flap tiles are the signature: fixed cell counts, a 1px hinge seam, stepped riffles on change.
- Flat, hard-stop surfaces; the only blurred shadow is the lift under what is mounted over the globe (search, tabs, drawer, card, sign).
- Data colours are not accents: event inks and layer colour ramps appear only on the globe, in keys and in glyphs that also carry a shape and a word.

## Colors

A near-neutral graphite housing with warm flap-white type, one signal yellow that directs, and one orange that cancels.

### Primary
- **Signal Yellow** (#ffc72c): the wayfinding voice. Fills the primary sign ("When will a satellite photograph me?"), the place sign planted on the globe, every pressed state (speed tile, 3D, switch), and the IMAGING NOW tiles. The current page and the open globe tab are marked with yellow text over a 2px yellow underline, not a fill, so a screen has one yellow block to press. Prints as text for board column heads, the forecast badge, the next-pass time on the now-showing plate, MAY MISS statuses, layer caveats and links. Also the optical paint on the globe and the optical ink swatch: yellow means "needs daylight". Focus ring, caret, selection and accent colour are this yellow.
- **Lit Signal Yellow** (#ffd75c): hover on yellow-filled controls and on links. Never a resting colour.
- **Sign Ink** (#0d0e10): the only text colour allowed on a yellow fill; equal to the housing black so a yellow plate reads as a cut-out of the board (12.4:1).

### Secondary
- **Cancellation Orange** (#ff6a3d): withdrawn, too old, or failed. CANCELLED and WITHDRAWN statuses, the STALE badge, the withdrawn orbit-age gauge, the hatched stretch of the clock scrubber past the orbit-data limit with its "Orbit data too old" caption, and the 1px border or text of error messages (6.8:1 on the housing).

### Neutral
- **Deep Space Black** (#05070a): the globe window behind the Earth and the inset of text inputs. The darkest surface; nothing sits darker.
- **Board Housing Black** (#0d0e10): the page, top bar, board, plates, sheet, plate buttons. The housing every panel is cut from.
- **Housing Recess** (#121417): the time strip, drawer list rows and the evidence rows in cards: a step down inside the housing.
- **Graphite Tile** (#1c1f23) and **Graphite Tile, Upper Flap** (#23272c): the two halves of every split-flap tile and tile button, split hard at 50%. Tile alone also fills the switch track and gauges.
- **Hinge Seam** (#060708): the 1px line across the middle of every flap tile and the border of tile buttons and switches.
- **Housing Rule** (#2a2e33): 1px borders on plates, sheet, inputs, board dividers and layer rows. Structure, not decoration.
- **Flap White** (#f3f0e7): the characters on the tiles, headings and body text (17:1). Radar paint and the radar ink swatch: white means "day and night".
- **Worn Flap** (#b9b5aa): secondary text: remarks, notes, coordinates, idle tabs and nav links, the own-model badge (9.4:1).
- **Faded Flap** (#8f8b82): tertiary text and muted board rows (NO PASS, RETIRED, TESTING), placeholders, the official and abstain badges (5.7:1).
- **Standby Grey** (#7d8086): globe canvas only. The diamond glyph and label of a satellite that is not imaging (4.9:1 on the label plate). A retired satellite keeps its grey diamond but is labelled only when hovered or selected, and a satellite still being tested is labelled by name alone; its card says the rest. Unselected ground tracks are dashed at a third of their colour's strength, borders at 38 % white and sea names at 55 %, so the live satellites and events lead.

### Named Rules
**The Word With Every Colour Rule.** A status is never only tinted. Every colour on the board, the badges and the globe arrives with a word (SCHEDULED, MAY MISS, CANCELLED, STALE, No evidence yet) or a legend line, and badges add a shape. Test: switch to greyscale and every state must still be readable.

**The One Cancellation Orange Rule.** Orange means withdrawn, too old, or failed, and nothing else. It is never decorative, never a hover, never a highlight.

**The Yellow Directs Rule.** Yellow marks what points the way or what is selected. When yellow fills a shape, its text is Sign Ink; when yellow is text, it sits on the housing black.

**The Data Ink Rule.** Colours that come from the data are not part of the interface palette. Event pins have their own inks (storm #6fd3ff, eruption #ff5a36, fire #ff9a2e, ice #d4f1ff, quake #f07ad8), each with its own glyph shape (ringed disc, cone, flame, square, open ring), and science layers use the producer's colour ramp (NASA GIBS colormaps, ESA WorldCover classes) drawn in their key with the producer's labels. These colours appear only on the globe, in a layer key and in an event glyph beside its word; never on a control, a border or a heading. The fire ink sits near Cancellation Orange, so a fire glyph is always a flame and always comes with the word.

## Typography

**Display / Board Font:** Martian Mono Variable at font-stretch 78% (wdth axis), with ui-monospace fallback
**Body / Sign Font:** Atkinson Hyperlegible Next Variable, with system-ui fallback
Both are self-hosted through fontsource (`@fontsource-variable/martian-mono/wdth.css`, `@fontsource-variable/atkinson-hyperlegible-next`). The root size is 15px, so 1rem is 15px throughout.

**Character:** A condensed, square-shouldered mono that prints like a Solari board, beside a sans designed for low-vision legibility that reads like airport signage. The mono is the machine; the sans is the human voice.

### Hierarchy
- **Display** (Martian Mono 600, 1.3rem, line-height 1, 78% width): the clock in the time strip.
- **Headline** (Atkinson 800, 1.45rem ≈ 22px, 1.1; 1.25rem on phones): the card title (a satellite, an event, a place).
- **Sign** (Atkinson 800, 1.12rem ≈ 17px, 1.15, +0.005em): the yellow primary sign. Its sub-line drops to 0.74rem 600 at 82% opacity. On phones the sign is 1rem.
- **Title** (Atkinson 800, 0.95 to 1rem, 1.15): drawer group headings ("Places worth a look", "Storms") and card section headings ("Who photographs it next"). Sentence case.
- **Plain** (Atkinson 400, 1.02rem, 1.45): the two plain sentences that open a card.
- **Plate** (Atkinson 800, 0.86rem): plate labels ("Now showing", "Painted in the last 12 hours", "On top"). Plate buttons use it at 700. Globe tabs use it in sentence case at 700.
- **Body** (Atkinson 400, 15px, 1.5): sentences.
- **Body small** (Atkinson 400, 0.8 to 0.86rem): drawer notes, list-row explanations, legend rows, captions, privacy lines.
- **Flap** (Martian Mono 600, 0.95rem, line-height 1, 78% width, uppercase by construction): every character on a pass-strip tile.
- **Label** (Martian Mono 600, 0.82rem, +0.04em, uppercase): tile buttons on the housing (×60, NOW, FOLLOW). Inline data in mono (coordinates, the next-pass time, the live picture's satellite, timestamp and byte meter) runs 0.72 to 0.82rem at 500 to 600 without the caps.
- **Badge** (Martian Mono 700, 0.68rem, +0.06em, uppercase): origin and status badges.
- **Kicker** (Martian Mono 700, 0.7rem, +0.1em, uppercase, Signal Yellow): the line above a card title that says what kind of thing the card is (A POINT ON EARTH, WORTH A LOOK, YOUR LOCATION, an event's kind and its feed). The only label that stands above a heading.

On the globe canvas, satellite and event labels are Martian Mono 600 at 12px (the canvas font shorthand carries no stretch, so they draw at the face's default width) and the place sign is Atkinson 700 at 15px in capitals.

### Named Rules
**The Board Prints, the Sign Speaks Rule.** Martian Mono is for what a board would print: times, countdowns, satellite and instrument names, statuses, coordinates, the clock, badges, kickers, and the controls mounted on the housing. Atkinson is for what a sign or a person says: the sign, headings, plate labels and every sentence. Prose is never set in mono.

**The Standing Heading Rule.** Plate, drawer and card headings stand in sentence-case Atkinson 800. The one label allowed above a heading is a card's kicker, and it must name what kind of thing the card is; a kicker that only decorates is cut.

**The Ten Pixel Floor Rule.** No text goes below 0.66rem (about 10px). Smaller labels are cut, not shrunk.

## Layout

The globe page is a fixed-height grid: a top bar, then the globe window. The globe fills the window down to the time strip (58px; 52px on phones), and everything else is mounted over it in fixed places, 16px in (10px on phones).

- **Top left, the HUD column** (`min(380px, 100% - 32px)` wide, 8px gaps): the search box (44px) with the four globe tabs joined beneath it as one block (Layers, Events, Satellites, Places; 40px, split by 1px rules), and under them the open tab's drawer, which scrolls inside itself and stops 150px above the strip.
- **Right edge, the card** (`min(410px, 100% - 32px)` wide, from the top gutter down to the strip): one card at a time, a Back button through what was opened before, a tile close button. The card's head (kicker, title, a sub-line, mono coordinates) sits over a 1px rule; the body scrolls with 16px between sections.
- **Bottom left, the plates:** the layer key (when an overlay is on), the now-showing plate and the paint legend, as sections of one panel split by 1px rules.
- **Bottom right:** the zoom plates and the 3D tile (40px squares joined in one column).
- **Bottom, the time strip:** play, speeds, Now, the day steps, a flexible scrubber and the clock pushed right.
- **First run:** one yellow sign low in the middle of the window, pointing at a live event or saying "click any satellite".
- **Rhythm:** a 2px seam separates sibling tiles, speed tiles and list rows; joined controls (the tabs, the zoom column, the plates) are split by a 1px rule; 8, 12, 16 and 24px carry structure. Spacing tokens are `--s2` to `--s5`; the 2px seam is a literal used throughout.

**Responsive behaviour.** At 760px and below the drawer and the card become one bottom sheet that rises from the time strip, with a drag handle and three snaps (peek 30%, half 56%, full to 128px below the top); a card opens at half and replaces the drawer. The tabs stay in one row of four, the speeds, now-showing plate, zoom plates and credits hide, and the plates hide while the sheet is up or the first-run sign is showing (one thing at a time on a first visit). Every camera flight frames its target in the band between the tabs and the sheet, not in the middle of the canvas. At 520px the brand name hides behind its mark.

**The Clear Middle Rule.** Drawers keep to the left, cards to the right, keys and plates to the bottom corners, so the middle of the Earth stays clear for what was clicked. On a phone, where the sheet takes the bottom half, the middle moves up with it.

The Lab, Arena and About pages inherit these tokens inside a 1120px reading column. They were not redesigned and set no layout rules for this system.

## Elevation & Depth

The system is flat at rest, built from hard-stop fills and 1px rules. Depth comes from two places only: a lift under what is mounted over the globe, and the bevel of the tiles themselves. There is no glass: no backdrop blur and no translucent cards. The plates over the globe are housing black at 90% so imagery does not punch through, and they carry no shadow.

### Shadow Vocabulary
- **Lift** (`box-shadow: 0 12px 32px rgba(0, 0, 0, 0.55), 0 2px 6px rgba(0, 0, 0, 0.5)`, `--lift`): the search box, the globe tabs, the drawer, the card and the yellow sign. Nothing else.
- **Tile bevel** (`box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.05), 0 1px 0 rgba(0, 0, 0, 0.6)`): tile buttons. Flap cells use the same with a 1px blur on the lower edge (`0 1px 1px rgba(0, 0, 0, 0.7)`). This is the physical edge of a tile, not a drop shadow.

### Named Rules
**The Mounted, Not Floating Rule.** Anything over the globe is opaque board material with a 1px Housing Rule border and a 3px corner (10px at the top of the phone sheet). What the visitor works in (search, tabs, drawer, card, sign) carries the lift; plates sit flat on their border.

## Shapes

Three radii and a small set of marks. Containers and controls (plates, sheet, sign, tile buttons, inputs, tabs, nav links) take a 3px corner, the slight softening of an enamel plate. Split-flap cells, badges, the switch and the scrubber thumb take 2px. Ink swatches, gauges and the switch knob take 1px. Container and control borders are 1px and solid; the exceptions are the housing's 3px top lip, the 2px Sign Ink keyline on the scrubber thumb, and the dashed border of the "Type coordinates" disclosure.

The diamond is the recurring mark: the brand mark (a yellow tile with a board-black diamond), every satellite on the globe (an 18px diamond with a 3px board-black keyline, filled when it paints, hollow when it only tracks), and the own-model badge marker. Circles are reserved for marks, never for containers: the official badge dot, the live-clock dot, the place marker on the globe. The place sign is a 32px yellow plate with a 3px corner and a pointer dropped to the spot.

**The Three Radii Rule.** 3px for containers and controls, 2px for tiles and badges, 1px for swatches and gauges. Nothing is rounder; nothing is pill-shaped.

**The Hatch Rule.** Hatching marks a region that is not solid fact: the wide optical swath painted only for its last hours (yellow, 135°), the scrubber past the orbit-data limit (orange and housing black, 135°, 3px/7px), the live picture's search strip while it looks for a clear scene (vertical tile and housing stripes, 2px/6px), and the vegetation and burn severity views where a scene's own mask saw cloud, shadow or cirrus (light grey stripes, 135°, 2px every 8px, over a dimmed gap, continuous across tiles). Solid fill means known.

## Components

### Buttons
Three kinds, each with one job.
- **Sign button** (the page's one primary action): Signal Yellow fill, Sign Ink text in the Sign role, 3px corner, `14px 18px 14px 14px` padding with a 22px wayfinding arrow leading, the lift shadow. A sub-line under the label says what happens to your data. Hover warms to Lit Signal Yellow; press drops it 1px. A small variant (padding `10px 14px 10px 10px`, no lift) asks for the live 10 m picture in the point card.
- **Tile button** (controls on the housing: play, speeds, Now, the day steps, Back, close, zoom, 3D): a split-flap tile, upper half Graphite Tile Upper Flap and lower half Graphite Tile, 1px Hinge Seam border, tile bevel, Label type in capitals, `6px 10px` (6px square when icon-only). Hover turns the characters yellow; pressed (`aria-pressed`) fills yellow with Sign Ink text. Zoom tiles sit on housing black with a Housing Rule border.
- **Plate button** (coordinate submit, "Try again" on a failed feed, card actions such as "See it from orbit"): housing black, 1px Housing Rule border, Atkinson 700 at 0.86rem, `5px 10px`. Hover turns border and text yellow.
- **Link button:** Signal Yellow underlined text (3px offset), hover Lit Signal Yellow. Used for in-sentence actions ("Jump 25 days ahead to see it happen", "Stop sending places").
- **List row** (drawer rows: a satellite, an event, a place worth a look): Housing Recess fill, a 1px transparent border, 2px corner, `7px 10px` (`8px 10px` for places), a bold name over a Body-small line (a satellite's kind and status, an event's latest report, a place's reason to look); satellites and events lead with their 12px glyph. Hover turns the border to Housing Rule; the open item's border is Signal Yellow.
- **Disabled:** 45% opacity and a not-allowed cursor.

### Badges
- **Style:** Martian Mono 700 capitals at 0.68rem, `2px 6px`, 2px corner, a 1px border in the current colour, and a 7px marker before the word.
- **Shape and word:** official, the usual case, is Faded Flap with a filled circle and no frame; own-model is Worn Flap with a diamond; forecast is Signal Yellow with a triangle; stale is Cancellation Orange with a square; abstain ("No evidence yet") is Faded Flap with a hollow circle. Each badge says its class in words; the shape is the second channel.

### Plates, drawers and cards
- **Plates** (now showing, paint legend, layer key): sections of one panel in housing black at 90%, with a 1px Housing Rule border, a 3px corner and no shadow; each section is `8px 10px` and the sections are split by 1px rules. A sentence-case Plate-role label, then content. The now-showing plate and the key's head are buttons that open the Layers drawer: hover turns their words yellow. Legend rows pair an 18×9px ink swatch with a sentence ("Optical: only in daylight"). The layer key shows the producer's ramp or class swatches with their labels, the date shown ("12 NOV 2026 · latest published"), a failing-tiles line in orange when tiles did not load, and, under the cursor, the value with its date.
- **Drawer:** opaque housing black, 1px Housing Rule border, 3px corner, the lift, `12px 16px 16px`. Group heads pair an event glyph or nothing with a Title-role heading, a count and a switch; a Body-small note under each says what the group is and how it was chosen. Long groups fold behind "List all N". A failed feed is a line with the reason in an alert and a plate button to try again.
- **Card:** opaque housing black, 1px Housing Rule border, 3px corner, the lift. It slides in 14px from the right over 320ms on `--ease-out` (rises 24px on phones). The head carries the kicker, the Headline title, a sub-line ("111 km from Ramechhap, Nepal") and mono coordinates; the body opens with the two plain sentences, then the card's own facts, then "Deeper" disclosures ("How it works", "How sure") behind a 1px rule, then the pass strip and the privacy line.
- **Live picture block:** no frame of its own, because the picture is on the globe. The card holds its timestamp in mono (satellite · date · time UTC), its age and local clear share in body text (with "Joined from the 2 neighbouring tiles of this pass" when it is), a Fly in tile button beside a "Wider view (60 km)" / "Back to 20 km" tile button, the view switch, one line on what the view shows, the value at the point ("At the point" in the Plate role, then the reading), the byte meter in mono (0.78rem, tabular figures) and the How sure drawer. While it searches, a 72px hatched strip.
- **View switch** (True colour · Vegetation · Infrared): a radio group drawn as a row of tile buttons; the chosen one fills yellow with Sign Ink text like a pressed tile, a view the scene lacks bands for is drawn in Faint Flap and cannot be chosen. Arrow keys move along it, as in any radio group.
- **Before and after (a fire's card):** the same block as the live picture, with a two-row list (Before, After: satellite · date · clear share in mono), the days between them against the first report, the view switch (True colour · Infrared · Burn severity), and in severity the burned area: "Burned, at any severity" in the Plate role with the total in Signal Yellow mono, then one row per class with its swatch and square kilometres, worst first.
- **Split divider:** while the two pictures lie side by side, a full-height 3px Signal Yellow line edged in housing black, with a 28 × 44px yellow grip carrying two chevrons, at mid-height on a desktop and 28 % down on a phone (above the card's sheet). "Before · date" and "After · date" flaps in mono caps hug the grip on either side. It is a real slider: only a 44px strip round the line takes the pointer (a touch target), arrow keys move it a hundredth, Page keys a tenth, Home and End to the edges; focus draws a yellow-and-black inset ring round that strip, not round the globe, and the card's "Move it with the keys" sends focus there.
- **Live picture plate:** a plate above the layer key while the picture is on screen: "Live picture" and the view, the satellite and date in Signal Yellow, the view's key (the NDVI ramp with the producer-style labels and a hatch swatch for "no evidence"; the infrared swatches marked "Typical colours, not exact ones"), and under the cursor the reading with its pixel size. The picture's colours are data inks (see the Data Ink Rule). While it is on screen the globe's ground atmosphere is not drawn, so the picture shows the data's own colours.

### Inputs / Fields
- **Text and number inputs:** Martian Mono at 78% width, Flap White on Deep Space Black, 1px Housing Rule border, 3px corner, `5px 8px`. Placeholder in Faded Flap; caret in Signal Yellow.
- **Focus:** every focusable element shows a 2px Signal Yellow outline at 2px offset (inset on the globe canvas).
- **Switch:** a 34×18px Graphite Tile track with a Hinge Seam border and a 12px square knob in Faded Flap; on, the track fills yellow and the knob turns Sign Ink and slides 16px.
- **Clock scrubber:** a 6px track, Graphite Tile Upper Flap up to the orbit-data limit and orange hatching beyond it; a 12×20px yellow thumb with a 2px Sign Ink border.
- **Errors:** a housing-black message with a 1px Cancellation Orange border, Flap White text that names the problem and the recovery.

### Navigation
- **Top bar:** housing black with a 1px rule beneath. The brand mark and the wordmark (Atkinson 800, 1.08rem, capitals, +0.08em) with a Worn Flap tagline. Nav links are Atkinson 700 at 0.9rem in Worn Flap, `6px 12px`; hover goes Flap White; the current page is yellow text over a 2px yellow underline. On phones the tagline hides, then the wordmark.
- **Globe tabs** (Layers, Events, Satellites, Places): one housing-black strip joined under the search box, with the lift; each tab is a pictogram and an Atkinson 700 word at 0.88rem in Worn Flap, split from the next by a 1px rule; hover goes Flap White; the open tab (`aria-expanded`) is yellow on Board Inset over a 2px yellow underline. When a live feed fails, the Events tab carries a 16px orange "!" disc, hidden from screen readers, and the failure is described to them instead.

### Split-flap tiles (signature)
The pass strip in satellite and point cards ("Who photographs it next") is printed in them, one row per satellite. Each value is uppercased and padded to a fixed cell count (time 5, in 6, status 9), and each character sits in its own cell: 1.02em × 1.5em, a 2px corner, upper half Graphite Tile Upper Flap and lower half Graphite Tile split hard at 50%, a 1px Hinge Seam across the middle, the tile bevel, 2px between cells. Screen readers get the plain value; the cells are hidden from them.
- **Tones:** SCHEDULED prints Flap White. IMAGING NOW fills the status cells yellow with Sign Ink and flashes them every 1.2s in hard steps, like BOARDING. MAY MISS prints yellow. CANCELLED prints the status in orange and dims the rest of the row to Worn Flap. NO PASS, RETIRED and TESTING print Faded Flap.
- **Remarks:** under each row, plain Atkinson, not tiles ("Orbit data 0.3 d old"): Worn Flap, orange for cancelled rows, yellow for may-miss rows.

**The Riffle on Change Rule.** A tile moves only when its value changes. Changed cells riffle forward through the character sequence in 38ms steps, 3 to 6 steps each, staggered 14ms per cell and 45ms per row so the strip settles top to bottom; the whole riffle stays under half a second. A value that changes more often than every 1.5s just lands, and under reduced motion every value lands at once.

### Globe marks (canvas)
- **Satellites:** 18px diamonds with a 3px housing-black keyline. Yellow for optical (needs daylight), Flap White for radar (day and night), Standby Grey when not imaging; hollow when the instrument tracks without painting. Labels are Martian Mono 600 at 12px on housing black at 82%, `4px 6px` padding, placed so none overlap; retired or testing satellites carry the word after a middle dot.
- **Ground tracks:** 1.5px dashed lines (14px dashes) in the satellite's ink at 60%, 45 minutes ahead.
- **Paint:** the last 12 hours of imaging draped over the Earth. Optical yellow at 90%, radar Flap White at 80%, the wide optical swath hatched yellow at 50% over its last 3 hours only. Strips fade with age; the whole layer is strong from far away (62%) and a light wash close in (22%).
- **Place sign:** the chosen place's name in Atkinson 700 15px capitals on a 32px Signal Yellow plate with a pointer, above a 9px yellow point with a 3px housing-black outline. It is pulled toward the camera so lines near the ground never cross it, by at most half the camera's distance so it never vanishes close up.
- **Event pins:** the kind's glyph in its data ink (see the Data Ink Rule) with a housing-black keyline, 10 to 30px: quakes scale with magnitude. A pin appears only once the clock reaches the event's first report. Storm and iceberg tracks are 2px lines in the ink, drawn only up to the clock. Storm names are always labelled; other events are labelled when hovered or selected.

### Icons
Authored SVG pictograms in the grammar of airport wayfinding: one 24-unit grid, a single 2.4 stroke, square caps and miter joins, drawn in the current colour. Only play is filled. Set: arrow, back, locate, play, pause, close, camera, chevron, now, satellite, plus, minus, search, layers, pin, eye, follow, pulse.

## Do's and Don'ts

### Do:
- **Do** print every pass-strip value (times, countdowns, statuses) and the clock as split-flap tiles: Martian Mono 600 at 78% width, Flap White on graphite halves with the 1px Hinge Seam, padded to the column's fixed cell count.
- **Do** write every status as a word and pair every badge with a shape: circle official, diamond own-model, triangle forecast, square stale, hollow circle abstain.
- **Do** give each surface one Signal Yellow sign for its primary action, with a wayfinding arrow, Sign Ink text, Atkinson 800 and the lift shadow.
- **Do** mount everything over the globe on housing black (plates at 90%) with a 1px Housing Rule border and a 3px corner; answer hover by turning the border or characters yellow.
- **Do** show selection by filling yellow with Sign Ink text: the open globe tab, the current nav link, pressed speed tiles and the 3D tile, a switch that is on. The open item in a drawer list gets a yellow border.
- **Do** open every card with two plain sentences a stranger can read, and keep the numbers one tap deeper under "How it works" and "How sure".
- **Do** frame what was clicked in the visible part of the globe: beside the card on a wide screen, above the sheet on a phone.
- **Do** keep plate, drawer and card headings in sentence-case Atkinson 800; only a card's kicker may stand above its title.
- **Do** reserve tracked yellow Martian Mono capitals for the card kicker.
- **Do** hatch anything that is not solid fact, and fill solid only what is known.
- **Do** move the tiles in steps: riffles on change, the 1.2s stepped flash for IMAGING NOW, the stepped live-clock blink. Ease (`cubic-bezier(0.16, 1, 0.3, 1)`) only the card's and drawer's slide-in, camera flights and 120 to 160ms colour changes on controls, and switch all of it off under reduced motion.
- **Do** hide controls before shrinking characters on a phone.
- **Do** draw icons from the 24-unit wayfinding set (2.4 stroke, square caps, miter joins), and wait for both faces to load before baking text into canvas labels or signs.

### Don't:
- **Don't** build floating dark-glass panels: no backdrop blur, no translucent cards, no glowing or neon borders.
- **Don't** add a second accent hue to the interface. Yellow directs, orange cancels, everything else is housing neutral or Flap White; data inks stay on the globe, in keys and in glyphs.
- **Don't** use Cancellation Orange for anything that is not withdrawn, too old or failed.
- **Don't** tint a row, badge or mark without the word that says what the tint means.
- **Don't** put a decorative label or eyebrow above a heading. A card's kicker is allowed because it says what kind of thing the card is; nothing else gets one.
- **Don't** mark an active row or card with a coloured side stripe; the yellow switch and its word already say it is on.
- **Don't** set sentences in Martian Mono, and don't set tile values (times, names, instruments, statuses) in Atkinson.
- **Don't** use smooth decorative gradients. Fills are flat or hard-stop: tile halves and hatching.
- **Don't** use zero-blur offset block shadows; the tile bevel's 1px edge is the only hard edge, and the lift belongs to what is mounted over the globe for the visitor to work in.
- **Don't** round anything past 3px or make pills; circles are marks, not containers.
- **Don't** crossfade or ease a changing tile value; it riffles or it lands.
- **Don't** set text below 0.66rem.
