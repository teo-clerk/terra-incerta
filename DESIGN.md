---
name: Terra Incerta
description: A calm instrument over the Earth and everything that watches it: black space, one dark graphite material you can just see the globe through, lit from the top left so that raised means press and pressed in means hold; one typeface, one blue, and a word beside every colour.
colors:
  backdrop: "#000000"
  surface: "#1f2329"
  ground: "#1a1d22"
  surface-2: "rgba(255, 255, 255, 0.05)"
  surface-2-hi: "rgba(255, 255, 255, 0.075)"
  fill: "rgba(255, 255, 255, 0.1)"
  fill-hi: "rgba(255, 255, 255, 0.15)"
  well: "rgba(0, 0, 0, 0.26)"
  separator: "rgba(255, 255, 255, 0.09)"
  glass: "rgba(23, 27, 33, 0.72)"
  glass-thick: "rgba(25, 29, 36, 0.82)"
  sheen: "rgba(255, 255, 255, 0.045)"
  label: "#f2f4f8"
  label-2: "rgba(232, 238, 248, 0.72)"
  label-3: "rgba(232, 238, 248, 0.54)"
  accent: "#1f6fe0"
  accent-hover: "#1b62c8"
  on-accent: "#ffffff"
  accent-text: "#8fc1ff"
  accent-text-hover: "#b4d6ff"
  focus: "#ffffff"
  good: "#3ddc69"
  warn: "#ffab2e"
  bad: "#ff453a"
  bad-text: "#ffa79f"
  on-status: "#000000"
  ink-optical: "#ffffff"
  ink-radar: "#bfb4ff"
typography:
  page-title:
    fontFamily: "Inter Variable, Inter, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "clamp(2.2rem, 1.4rem + 2.6vw, 3.6rem)"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "-0.03em"
  card-title:
    fontFamily: "Inter Variable, Inter, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "22px"
    fontWeight: 700
    lineHeight: "27px"
    letterSpacing: "-0.02em"
  section-title:
    fontFamily: "Inter Variable, Inter, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "15px"
    fontWeight: 650
    lineHeight: "20px"
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Inter Variable, Inter, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: "22px"
  card-plain:
    fontFamily: "Inter Variable, Inter, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: "23px"
  control:
    fontFamily: "Inter Variable, Inter, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "14px"
    fontWeight: 590
    lineHeight: "18px"
  caption:
    fontFamily: "Inter Variable, Inter, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: "18px"
  badge:
    fontFamily: "Inter Variable, Inter, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: "16px"
rounded:
  panel: "22px"
  control: "14px"
  row: "12px"
  pill: "999px"
spacing:
  s2: "8px"
  s3: "12px"
  s4: "16px"
  s5: "24px"
  s6: "40px"
components:
  button-secondary:
    backgroundColor: "{colors.fill}"
    textColor: "{colors.label}"
    typography: "{typography.control}"
    rounded: "{rounded.control}"
    padding: "7px 12px"
    height: "34px"
  button-secondary-hover:
    backgroundColor: "{colors.fill-hi}"
  button-secondary-pressed:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.control}"
    padding: "12px 18px 12px 14px"
  button-primary-hover:
    backgroundColor: "{colors.accent-hover}"
  chip:
    backgroundColor: "{colors.fill}"
    textColor: "{colors.label}"
    rounded: "{rounded.pill}"
    padding: "6px 12px"
  jump-chip:
    backgroundColor: "{colors.surface-2-hi}"
    textColor: "{colors.label-2}"
    rounded: "{rounded.pill}"
    padding: "0 9px"
    height: "26px"
  search:
    backgroundColor: "{colors.glass}"
    textColor: "{colors.label}"
    rounded: "{rounded.pill}"
    height: "44px"
  tab-bar:
    backgroundColor: "{colors.glass}"
    rounded: "{rounded.pill}"
    padding: "4px"
  tab-open:
    backgroundColor: "{colors.fill-hi}"
    textColor: "{colors.label}"
    rounded: "{rounded.pill}"
    height: "36px"
  card:
    backgroundColor: "{colors.glass-thick}"
    textColor: "{colors.label}"
    rounded: "{rounded.panel}"
  drawer:
    backgroundColor: "{colors.glass-thick}"
    textColor: "{colors.label}"
    rounded: "{rounded.panel}"
    padding: "16px"
  plate:
    backgroundColor: "{colors.glass}"
    textColor: "{colors.label}"
    rounded: "18px"
    padding: "10px 14px"
  row:
    backgroundColor: "{colors.surface-2}"
    rounded: "{rounded.row}"
    padding: "10px 12px"
  status-word-go:
    backgroundColor: "{colors.good}"
    textColor: "{colors.on-status}"
    rounded: "{rounded.pill}"
    padding: "1px 8px"
  status-word-bad:
    backgroundColor: "{colors.bad}"
    textColor: "{colors.on-status}"
    rounded: "{rounded.pill}"
    padding: "1px 8px"
---

# Design System: Terra Incerta

## Overview

**Creative North Star: "The Calm Instrument"**

Terra Incerta is a window onto the Earth and everything that watches it, set in the face of a quiet instrument. The globe is the content; the interface is a few pieces of one dark material that recede around it and step forward only when something is opened. Black space behind, white type, sentence case, one typeface, one blue. Nothing shouts: a mark is tapped, a card explains it in two plain sentences, and one step deeper it says how it works and how sure it is. That last line is the product's whole position: nothing is shown as more certain, recent or official than its evidence, so the interface may never be more confident-looking than the data.

The material is matte graphite, thin enough that the Earth's light shows through it. One light falls on it from the top left. What stands proud of it can be pressed; what is pressed into it holds something (a field, a track, a readout) or is being held down (an open clock, a chosen row). Depth is therefore information, never ornament: a visitor can tell a control from a reading before reading either. The direction is the author's, pinned on 2026-12-23 (a dark neumorphism) and 2026-12-24 (with a light transparency); it replaces the glass of 2026-11-18 and keeps its layout, words, type and restraint. It refuses the dashboard of labelled clutter and the neon console as a default; console mode is the visitor's own choice, a switch in the header.

Text must stay readable over anything the globe can put behind it, snow, cloud and desert included. Soft interfaces usually fail there, so this one is held to it by tests: every text colour is measured at the brightest corner of every surface, over white cloud, and no state rests on a soft shadow alone.

**Key Characteristics:**
- One material at two thicknesses (72 % and 82 %) over a blur that also dims what is behind it to 60 %.
- One light, top left: faces fade from lit to unlit along 145 degrees; shadows fall to the bottom right.
- Raised to press, pressed in to hold. A press sinks the control under the finger in 100 ms.
- Inter Variable in sentence case, at optical sizes; no uppercase labels. Console mode alone sets its readouts in JetBrains Mono.
- One accent blue, split by job: fill (#1f6fe0) with white text, text (#8fc1ff) for links, the open tab's icon, a groove's filled part and the dial's marks.
- Status green, amber and red always carry a word or a shape.
- Concentric corner radii (22, 14, 12) plus pills.

### Console mode

A switch in the header ("Console", `aria-pressed`, remembered in this browser) sets `data-mode="console"` on the root. The console token block changes one thing: `--font-data` becomes JetBrains Mono Variable (fetched the first time the mode is turned on, the platform's monospace until then). A heads-up display joins the globe at the top right, the same thin graphite as the plates: the view's centre, the camera's height and the clock in UTC as monospace readouts with Inter labels, and the sensor looks as a radio group, each row with its number key in a hairline keycap. On a phone it runs across under the clock's row, its looks as chips with the chosen one filled blue. Between 841 and 1120 px it gives way to an open card. A styled look's plate always begins "Styled picture:"; the measured one ("Thermal, measured", key 5) begins "Measured by" its instrument, shows a registry layer with its key, and locks that layer's switch in the Layers list while it holds it.

### The sky

Calm mode's space is plain black. The real star sky (the Yale Bright Star Catalogue's 9,096 stars over the ESO Milky Way glow at 40 %) is the visitor's switch at the foot of the Layers list, and always on in console mode; the stars are dots a CSS pixel or so across, coloured but desaturated, so the sky stays a backdrop and never competes with the globe's marks.

## Colors

A near-monochrome palette of black, graphite and white-alpha, with one cool blue and a status triad used only as marks beside words. Every neutral is chosen against the worst case: white cloud under a translucent panel.

### Primary
- **Fill Blue** (#1f6fe0, falling to #1a5fc6 away from the light): the main action, a pressed toggle, a chosen segment, a selected result, a switch that is on. Always carries white (#ffffff) text or a light knob. Hover darkens to #1b62c8, so the white label keeps 4.5:1.
- **Link Blue** (#8fc1ff): links, the open tab's icon, the ring round a chosen row, a slider's filled groove, the dial's lit marks, the caret. Hover is #b4d6ff.

### Neutral
- **Open Space** (#000000): the globe's backdrop; also the dark outline drawn round marks and names on the canvas.
- **Graphite** (#1f2329): the material, solid: the fallback for both see-through thicknesses. **Ground** (#1a1d22): the reading pages, which are the material itself.
- **Thin Graphite** (rgba(23, 27, 33, 0.72)): small chrome over the globe: header, search, tabs, plates, zoom, clock.
- **Thick Graphite** (rgba(25, 29, 36, 0.82)): the card, the drawers, the clock's popover, a story.
- **Lit faces**, all white washes that fade along 145 degrees, named by their brightest point: a **row** (0.05; 0.075 hovered or on) and a **control** (0.10; 0.15 hovered or open). See-through, so one button works on every ground.
- **Well** (rgba(0, 0, 0, 0.26)): what is pressed in. It darkens, so text in a well reads better than text beside it.
- **Hairline** (rgba(255, 255, 255, 0.09)): separators.
- **Paper White** (#f2f4f8): primary text. **Secondary** (rgba(232, 238, 248, 0.72)): supporting text. **Tertiary** (rgba(232, 238, 248, 0.54)): large text and marks only.

### Status and data inks
- **Go Green** (#3ddc69), **Caution Amber** (#ffab2e), **Failure Red** (#ff453a): marks and fills. Text on a status fill is black (#000000). Red as text is **Soft Red** (#ffa79f), readable on every surface.
- **Optical White** (#ffffff) for camera strips and satellites; **Radar Violet** (#bfb4ff) for radar strips. Event kinds (storm, volcano, fire, ice, quake) each have an ink in the canvas file, each paired with its own glyph shape; they are data, not chrome.

The globe's canvas draws the same colours as solid hex twins (web/src/globe/ink.ts), because CSS cannot reach it; a test holds the two together.

### Named Rules
**The One Blue Rule.** Blue is the only chromatic accent in the chrome. Fill blue takes white text; link blue is text. Never swap them: white on #8fc1ff fails, and #8fc1ff is never a button's fill.
**The Word Beside the Colour Rule.** Green, amber, red and every event ink are always paired with a word or a distinct shape. A status that is only a hue does not ship.
**The 4.5 Rule.** Every text colour holds 4.5:1 at the lit corner of each surface, over white cloud as the blur leaves it (enforced in styles/materials.test.ts, which reads the blur's brightness from the stylesheet). Tertiary label is 3:1 and only for large text and marks. Red marks and fills use --bad; red text uses --bad-text. A new fill a row or plate takes (hover, on, open) is a token the test lays text on, never a one-off value.
**The Transparency Is Earned Rule.** The tints can be this light only because the blur dims what is behind to 60 %. Do not raise either for looks; the contrast test is the author of both numbers.

## Typography

**Display, body and data font:** Inter Variable (with Inter, system-ui, -apple-system, Segoe UI, sans-serif). Data inherits the same face; numbers use tabular figures where they must align.

**Character:** One quiet humanist grotesque at optical sizes, in sentence case. Weight and size carry hierarchy; there is no second family and no capital-letter labelling. Headings tighten slightly (-0.01 to -0.02em), body stays at 0.

### Hierarchy
- **Page title** (700, clamp(2.2rem, 1.4rem + 2.6vw, 3.6rem), 1.15): Field Guide, Lab and Arena pages.
- **Lede** (400, 19px): the one sentence under a page title.
- **Card title** (700, 22px/27px, -0.02em): the opened thing's name; takes focus on open.
- **Section title** (650, 15px/20px, -0.01em): drawer and page sub-heads (20px on pages).
- **Body** (400, 15px/22px): default text. The plain sentence on a card is 16px/23px.
- **Control** (590, 14px/18px): buttons, tabs. The main action is 600, 16px/20px.
- **Caption** (400, 13px/18px): notes, subtitles, secondary lines; 12px for badges, table heads and legends.
- **Brand name** (650, 17px/22px, -0.015em).

### Named Rules
**The Sentence Case Rule.** Every label, tab, button and heading is sentence case. No uppercase, no letter-spaced small caps.
**The Subtitle Rule.** A card's kind ("Camera satellite") is a quiet line beneath the title in secondary white. Nothing sits above a heading as a kicker or eyebrow.
**The Weight Does the Work Rule.** Hierarchy is size and weight in one face; do not add a second family for emphasis or for numbers. Console mode's monospace readouts are the one exception, and only there.

## Layout

The globe is the layout: a canvas edge to edge, running on under a fixed header (52 px; 48 px on a phone), with chrome pinned to its corners on a 16 px gutter (10 px on narrow screens) below the header. Top left holds the search pill and the four-tab bar with its drawer (380 px wide at most). Bottom left holds the keys for whatever is drawn, one caption line naming the picture (it opens the Layers list) and, under them, the credits, which stay when a drawer hides the rest. Bottom right holds the clock's pill (44 px) with the zoom capsule above it. A card opens at the right (410 px at most) and ends above the clock, which never moves; with a card open the zoom moves to the card's left. The stylesheet loads in cascade order tokens, base, controls, shell, globe, card, story, pages, narrow, forced.

Spacing steps are 8, 12, 16, 24 and 40 px; panel padding is 16 px (20 px inside the card). Content pages (Lab, Arena, About) scroll under the header on the Ground, with the same type, their cards standing out of it. Breakpoints are 1100 px, 840 px and 520 px: at 1100 px the header's strapline goes, so the header stays one line; at 840 px the card and drawers become bottom sheets from the bottom edge (56 % height, with a drag handle; full height stops just under the header), and the clock's pill moves under the tabs at the right, its popover opening downwards.

### Named Rules
**The Chrome Recedes Rule.** Chrome sits in the corners at its content width; the middle of the globe stays clear. Add a control only if it earns a corner place.
**The Quiet Landing Rule.** The landing globe is a large Earth (about 80 % of a landscape window's height, 115 % of a portrait one's width), centred in the band the chrome leaves free, in plain black, with the satellites as dots. Their names, tracks and painted strips wait for the Satellites tab or a satellite's card; event marks for the Events tab, an event's card or a closer look (below 60 % of the landing height); place names and borders fade in below 75 % of it, or while the Layers list is open. A hovered or selected satellite always keeps its own name and track, and a place sign shows only while a card is open.
**The Keyboard Path Rule.** Every mark on the globe is also reachable from a drawer list; the drawers are the keyboard route, not an extra.

## Elevation & Depth

Depth is one light on one material. A floating panel is a see-through tint with a lit corner (the sheen), over a blur (22 px, 170 % saturation, 60 % brightness), with a rim that is light at the top left and dark at the bottom right, and a soft drop onto the globe. It never has a light shadow outside it: over black space that would glow. Inside a panel and on a page, where there is material around a control to catch the light, raised things carry both shadows.

### Shadow Vocabulary
- **Rim** and **Shadow**: a floating panel's edge, and its drop onto the globe.
- **Raised**: a control. **Raised row**: the same, lower, for rows, so a long list stays quiet. **Raised large**: a card on a reading page and the dial's knob.
- **Pressed**: a well, and any control while it is held down.
- **Chosen**: a 1.5 px Link Blue ring on a pressed row.
- **Focus** (a 2 px white outline, 2 px offset, with a 2 px rgba(0,0,0,0.75) halo): any focused control. The halo takes the place of the control's own depth and outranks it.

### Named Rules
**The One Light Rule.** Everything is lit from the top left. A face, a rim or a shadow from another side is a mistake.
**The Raised Is Pressable Rule.** If it stands proud it does something (rows, controls), or it is a card on a page; if it is pressed in it holds something. A reading is never raised, a button at rest is never a well.
**The Not By Shadow Alone Rule.** Every state also has a fill, a ring, a position, an icon's colour or a word. With more contrast asked for, each depth becomes a 1 px line; in forced colours the system's own colours draw the switch, the sliders and the dial.
**The Solid Fallback Rule.** Reduced transparency, more contrast and a browser that cannot blur all replace the see-through tints with solid Graphite and drop the blur. Every surface must work as solid.
**The No Card in a Card Rule.** What a page's card holds is a well, never a second raised card.

## Shapes

Soft and concentric. Panels are 22 px, controls inside them 14 px, rows inside panels 12 px, and anything that is a choice or a field of search is a pill (999 px). Small plates and the results list sit at 18 px. The close button on a card is a circle. The brand mark and tab icons are round-capped lines; the badge marker is the one square (7 px) because shape is how it says its status.

Icons live on a 24-unit grid with a 1.75 stroke and round caps and joins, one stroke weight everywhere; only play is a filled glyph. The brand mark is a half-lit globe: a 1.5 stroke ring with its right half filled.

### Named Rules
**The Concentric Rule.** A nested element takes the next step down (22, 14, 12), not a new number.
**The One Stroke Rule.** Icons are 24-unit, 1.75 stroke, round caps and joins, outline only. No glyph icons, no icon fonts, no mixed weights.

## Components

Quiet and tactile: low raised keys that brighten under the pointer and sink under the finger, and one blue key for the thing to do.

### Buttons
- **Shape:** 14 px radius (pill for chips), minimum height 34 px.
- **Secondary:** a raised lit face, Paper White text, 14px/590, padding 7 x 12. Hover brightens it; toggled on it becomes Fill Blue with white text.
- **Primary (the main action):** the same raised key in Fill Blue, white text, 16px/600, hover #1b62c8. It may carry a second line in 13px saying what happens ("a press that says so" for the 10 m picture fetch).
- **Chip:** a small raised pill, 13px/590, padding 6 x 12.
- **Press:** the control sinks (its face becomes a well, its shadow turns inward) with a scale of 0.98, in 100 ms on the ease-out curve. Disabled is 45 % opacity.

### Search and tabs
- **Search:** a pressed field in a 44 px floating ring, with a leading icon. Results are a Thick Graphite list at 18 px radius whose selected row fills blue.
- **Tabs:** a well in a floating ring; the open tab is the one raised key standing in it, its icon in Link Blue. Page navigation uses the same grammar. A segmented choice (speeds, a picture's view) is the same well with its chosen key in Fill Blue.

### Clock
- **Pill:** 44 px, holding a raised play or pause key and the time ("14:02 UTC · Live"; away from now, "09:15 UTC 19 Nov 3 d ago"). Live is a green dot and the word. Hovered, the time takes a fill; open, it is held down as a well; either way all its words turn primary.
- **Popover:** Thick Graphite, 22 px, 340 px at most, growing from the pill (up from the bottom right; down on a phone). It holds the day's dial beside the date, how far that is from now, a day back or forward, and Now; then the speeds, and the scrubber, bright where the orbit data reaches and dim where it does not, with its end dates, and a warning sentence when the clock is out of that reach. Escape closes it first and returns focus to the time; a press elsewhere or tabbing out closes it too.

- **The day's dial:** a raised knob, 114 px, in a ring of 48 marks, 148 px across: one turn is 24 hours, midnight at the top. The marks up to the time are Link Blue, a blue dot on the knob points at it, and the time stands on the knob's face (24px/650, with "UTC"). Turning it moves the clock in five-minute steps, through midnight into the next day; a press on the ring goes straight to that time of the same day. To the keyboard and a screen reader it is a slider, "Time of day": arrows a minute, Page Up and Down an hour, Home and End the day's ends. It is the fine control; the scrubber is the coarse one.

### On a phone
- **Pace:** the globe rests at 24 frames a second and full sharpness, and takes every frame it can from the first touch; while the camera moves it is drawn at one pixel per CSS pixel and sharpens 0.4 s after it stops. No antialiasing, and no relief fetched for tiles seen from thousands of kilometres up.
- **Material:** Graphite keeps a trace of see-through (93 % and 96 %) and drops the live blur, which would be drawn again behind every panel on every frame.

### Guided tour
- **When:** by itself on a first visit to the landing globe, once; again from About ("Replay the guided tour", #/?tutorial=1). Five steps: the globe, Layers, one layer's row in the open drawer, the search, Satellites. Finishing a first visit's tour leads to the Welcome; Skip and Escape go straight to the globe.
- **Ring:** 2 px of Link Blue with a dark halo either side, 3 px outside the control it is about (inside the edge for the globe). It lets every press through, and nothing is dimmed. In forced colours it is a 3 px Highlight line.
- **Card:** Thick Graphite, 22 px, 340 px wide: the count (12px), a title (17px/22px), one or two short paragraphs (14px/20px), then Skip on the left and Back and Next (the one blue key) on the right, each at least 44 px. It stands beside the left column, level with the control; for the globe, at the foot of that column. On a phone it is always at the foot, across the window.
- **Behaviour:** it never covers the control it is about, nor the search and tabs; short of room its words scroll and its buttons stay, and it points at the row's title line rather than the whole row. (At 400 % zoom, 320 x 256, the sheet leaves no room for both, and the card stands over the row.) A list the visitor opens is left to them (on a phone the card draws in to its buttons over it), and Escape closes that first. Opening a card or a story ends it quietly. It takes the focus only when nothing else holds it, and never traps it.

### Welcome
- **Place:** where the invitation stands, on a first visit only, once the guided tour is done.
- **Content:** Thin Graphite, 22 px. A title (17px/22px), two sentences on what the picture is (the dots, the clock's speed, the night), then three doors, each a 48 px key with an icon, a title and a quiet second line: the tour of places worth a look (the one blue key), the visitor's own next pass, and the day's event. "Or touch anywhere on Earth." closes it, and is the line where a refused location is explained.
- **Behaviour:** it is there as soon as the globe is and waits for no feed; the event's name fills its own row when it arrives, so nothing moves under the pointer. In a short window the doors come first and the explaining lines follow, one scroll down; it never covers the tabs. A drawer opened and closed again brings it back: only a card, a story or its close ends the first visit.

### Invitation
- **Place:** the foot of the left column, above the caption (full width at the bottom of a phone); shown on the landing view only, never with a card or a drawer open.
- **Content:** Thin Graphite, 22 px. A quiet kind line ("Wildfire", "A place worth a look"), the story's title (15px/600), and one line of what it is. One blue "Take me there" button; a circular close ("Not now") in the top right corner.
- **Behaviour:** the story is chosen once, when the feeds settle, so the button never changes under the pointer: an open wildfire first reported at least five days ago (largest first), else the day's strongest storm or quake, else a place worth a look. Taking it flies there and opens the card; the 10 m pictures still wait for their own press. A dismissed story is remembered in this browser and not offered again.

### Card and drawers
- **Style:** Thick Graphite, 22 px radius, rim and shadow. Readouts are wells. Header: a circular close button, a 22 px title, a quiet kind line, then a hairline. Body: one plain lead sentence (16px; on a point, who images it next and when, marked Forecast; on a place worth a look, the tour's "Next" above it), then the card's main action (ride along; see it from orbit; the latest real picture; a fire's before and after, which comes first), then readouts and passes, then "How it works", "How sure" and any list of what cannot be said yet, as disclosures with a turning chevron. No fact is dropped to make a card calm: it moves one tap deeper.
- **Motion:** the card grows from its side (scale 0.96 to 1 with a fade, 300 ms, easing out) and leaves the same way, quicker (180 ms, easing in); on a phone the sheet rises and sinks 24 px. A close waits for the exit; anything opened meanwhile cancels it.
- **Drawers:** the same Thick Graphite under the tab bar; they grow from where they were opened (scale 0.96 to 1, 300 ms) and shrink back the same way when closed (180 ms).
- **Rows:** low raised keys at 12 px radius, 6 px apart; a chosen one stays pressed in, ringed in Link Blue. A layer's row has 9 x 12 padding and two columns: the switch's 38 px, then the text. The title line spans both; under the switch sits the row's picture, 38 x 38 at 8 px radius with a hairline, a second label for the switch (pressing it works the switch, a screen reader hears only the title), dimmed a little while the row is off. A title's last bracket (its source and pixel) is drawn quieter, in the caption's 12px/16px secondary white, so the short name stands out; the label's text is unchanged. One line at the drawer's foot says when the pictures were made and that the globe shows the newest data.
- **Jump bar (Layers):** one line of six chips (Fire, Clouds, Photos, Map, Wind, Aircraft) stuck to the drawer's top edge, across its whole width, in the drawer's own material, so rows passing under it blur away. It redraws the drawer's rim over itself, and a hairline under it fades in over the first 16 px of scroll (always shown where scroll-driven animation is missing or motion is reduced). A chip is a low raised pill at the row's hovered brightness (as bright as its secondary text allows), 12px/590 in secondary white, 26 px tall from its 16 px line and padding (so it grows with its words), spaced across the line. Hover goes to the primary label and a control's face, and a press sinks it. In forced colours a chip gets a 1px outline. Each chip is named after where it lands, never after a claim ("live", "weather"). A press scrolls only the drawer, putting the place just under the bar, and moves the focus there. The bar's height is kept as scroll padding, so the focus never stops under it. A chip's description is the place it lands on ("Photos": "The picture underneath"). A bar that would cover more than a quarter of the drawer (two lines at 400 % zoom) lets go: it sits at the list's top and scrolls away, keeps no room, and a chip lands its place at the drawer's top.
- **Section notes:** a note that runs to more than one line becomes a one-line disclosure with the rows' chevron, and its whole text, word for word, is one tap deeper. The whole text keeps the note's id, so the switches it describes still hear all of it.
- **Asking another host:** a row that asks another host names it in one short line beside its switch, before any press ("Asks view.eumetsat.int only when on"). The full sentence opens its "What it is, and how sure".
- **Under an open drawer:** the drawer reaches down to just above the credits (their measured height plus 8 px), since the corner above them is hidden while it is open.

### Switches and fields
- **Switch:** a 38 x 22 pressed track with a hairline (its shape at 3:1), a round light knob; on is Fill Blue with the knob to the right (the fill blue, not link blue, for knob contrast).
- **Slider:** a 6 px groove pressed into the material, filled Link Blue up to a 20 px light knob (ui/groove.ts says how far).
- **Field:** a well at 12 px radius, no border, tabular figures; placeholder in secondary white. Focus is the global white ring.

### Badges and status words
A badge is a 7 px square mark plus a word in 12px/600, with no tinted capsule behind it (a tint would cost the word its 4.5:1). A status word on a card is a pill: green or red fill with black text, or a well with white text, and always says what the state is ("Imaging now").

## Do's and Don'ts

### Do:
- **Do** pair every colour that carries meaning with a word or a distinct shape.
- **Do** use Fill Blue (#1f6fe0) for fills and white text on it, and Link Blue (#8fc1ff) for text and marks.
- **Do** build a new floating panel from --chassis or --chassis-thick plus --rim and --shadow, and everything on it from --row, --face or --well with the depth that goes with it.
- **Do** take the next radius down for nested elements (22, 14, 12) and a pill for choices.
- **Do** write labels, tabs and headings in sentence case, and put a kind or subtitle line beneath a title.
- **Do** keep icons to the 24-unit, 1.75-stroke, round-capped set.
- **Do** run the contrast test (styles/materials.test.ts) whenever a text colour or a material changes.
- **Do** give feedback on the press itself, and keep reduced motion to short cross-fades.

### Don't:
- **Don't** put a kicker, eyebrow, or small uppercase line above a heading.
- **Don't** use colour alone for status, and don't use --label-3 for body text or give a row or plate a fill the contrast test does not lay text on.
- **Don't** add a second accent hue, a colour gradient, a glow, or a hard offset shadow to chrome; the only gradients are the light's own, on tokens.
- **Don't** raise a reading, or let a soft shadow be the only sign of a state.
- **Don't** tint a badge behind its word, or make the tints more see-through than their tested values.
- **Don't** introduce a display face, or use the monospace outside console mode's readouts.
- **Don't** use glyph or emoji icons, or mix stroke weights.
- **Don't** put secondary or status text on a control's lit face: over white cloud only the primary label stays at 4.5:1 there.
