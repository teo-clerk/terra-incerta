---
name: Terra Incerta
description: A calm window on the Earth and everything that watches it: black space, dark glass with a hairline rim, one typeface, one blue, and a word beside every colour.
colors:
  backdrop: "#000000"
  surface: "#1c1c1e"
  surface-2: "rgba(255, 255, 255, 0.05)"
  surface-2-hi: "rgba(255, 255, 255, 0.09)"
  fill: "rgba(120, 120, 128, 0.24)"
  fill-hi: "rgba(120, 120, 128, 0.4)"
  separator: "rgba(255, 255, 255, 0.1)"
  glass: "rgba(22, 22, 24, 0.8)"
  glass-thick: "rgba(28, 28, 30, 0.9)"
  label: "#f5f5f7"
  label-2: "rgba(255, 255, 255, 0.68)"
  label-3: "rgba(255, 255, 255, 0.5)"
  accent: "#0071e3"
  accent-hover: "#0064d1"
  on-accent: "#ffffff"
  accent-text: "#7cc0ff"
  accent-text-hover: "#a4d3ff"
  focus: "#ffffff"
  good: "#30d158"
  warn: "#ff9f0a"
  bad: "#ff453a"
  bad-text: "#ff9d94"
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
  row: "10px"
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
    backgroundColor: "{colors.fill}"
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

**Creative North Star: "The Calm Window"**

Terra Incerta is a window onto the Earth and everything that watches it. The globe is the content; the interface is a few pieces of dark glass that recede around it and step forward only when something is opened. Black space behind, white type, sentence case, one typeface, one blue. Nothing shouts: a mark is tapped, a card explains it in two plain sentences, and one step deeper it says how it works and how sure it is. That last line is the product's whole position: nothing is shown as more certain, recent or official than its evidence, so the interface may never be more confident-looking than the data.

Depth comes from translucency and a hairline rim, not from decoration. Panels are the same dark glass at two thicknesses, with the same corner logic and the same inner rim, so a search pill, a tab bar, a card and a drawer read as one family. The look is Apple-like in discipline (restraint, spring-soft presses, optical type), and is the author's pinned direction of 2026-11-18 and 2026-11-21. It refuses the dashboard of labelled clutter and the neon console as a default; console mode is the visitor's own choice, a switch in the header.

Text must stay readable over anything the globe can put behind it, snow, cloud and desert included. That single constraint explains the unusually dark glass tints, the white focus ring with a dark halo, and the rule that status is never colour alone.

**Key Characteristics:**
- Black space, dark translucent glass (80 % and 90 %) with a 1 px inner rim and a soft drop shadow.
- Inter Variable in sentence case, at optical sizes; no uppercase labels. Console mode alone sets its readouts in JetBrains Mono.
- One accent blue, split by job: fill (#0071e3) with white text, text (#7cc0ff) for links and the open state.
- Status green, amber and red always carry a word or a shape.
- Press feedback on the press itself: a 96-97 % scale in 100 ms.
- Three concentric corner radii (22, 14, 10) plus pills.

### Console mode

A switch in the header ("Console", `aria-pressed`, remembered in this browser) sets `data-mode="console"` on the root. The console token block changes one thing: `--font-data` becomes JetBrains Mono Variable (fetched the first time the mode is turned on, the platform's monospace until then). A heads-up display joins the globe at the top right, the same Smoked Glass as the plates: the view's centre, the camera's height and the clock in UTC as monospace readouts with Inter labels, and the sensor looks as a radio group, each row with its number key in a hairline keycap. On a phone it runs across under the clock's row, its looks as chips with the chosen one filled blue. Between 761 and 1120 px it gives way to an open card. A styled look's plate always begins "Styled picture:"; the measured one ("Thermal, measured", key 5) begins "Measured by" its instrument, shows a registry layer with its key, and locks that layer's switch in the Layers list while it holds it.

### The sky

Calm mode's space is plain black. The real star sky (the Yale Bright Star Catalogue's 9,096 stars over the ESO Milky Way glow at 40 %) is the visitor's switch at the foot of the Layers list, and always on in console mode; the stars are dots a CSS pixel or so across, coloured but desaturated, so the sky stays a backdrop and never competes with the globe's marks.

## Colors

A near-monochrome palette of black, graphite and white-alpha, with one cool blue and a status triad used only as marks beside words. Every neutral is chosen against the worst case: white cloud under a translucent panel.

### Primary
- **Fill Blue** (#0071e3): the main action, a pressed toggle, a chosen view, a selected result, a switch that is on. Always carries white (#ffffff) text or a white knob. Hover darkens to #0064d1, so the white label keeps 4.5:1.
- **Link Blue** (#7cc0ff): links, the open-state text, the caret. A little lighter than a stock iOS blue so it passes 4.5:1 over white cloud under glass. Hover is #a4d3ff.

### Neutral
- **Open Space** (#000000): the page and the globe's backdrop; also the dark outline drawn round marks and names on the canvas.
- **Graphite Panel** (#1c1c1e): the opaque panel and the solid fallback for every glass.
- **Smoked Glass** (rgba(22, 22, 24, 0.8)): small chrome over the globe: search, tabs, plates, zoom.
- **Thick Smoked Glass** (rgba(28, 28, 30, 0.9)): the card and the drawers.
- **Quiet Fill** (rgba(120, 120, 128, 0.24); 0.4 on hover or open): controls at rest and under the pointer.
- **Row Lift** (rgba(255, 255, 255, 0.05)): a row inside a panel, see-through so it lightens what it sits on. **Raised Row** (0.09): the same row hovered or switched on; the contrast test lays text on it too.
- **Hairline** (rgba(255, 255, 255, 0.1)): separators.
- **Paper White** (#f5f5f7): primary text. **Secondary** (rgba(255, 255, 255, 0.68)): supporting text. **Tertiary** (rgba(255, 255, 255, 0.5)): large text and marks only.

### Status and data inks
- **Go Green** (#30d158), **Caution Amber** (#ff9f0a), **Failure Red** (#ff453a): marks and fills. Text on a status fill is black (#000000). Red as text is **Soft Red** (#ff9d94), readable on every surface, glass included.
- **Optical White** (#ffffff) for camera strips and satellites; **Radar Violet** (#bfb4ff) for radar strips. Event kinds (storm, volcano, fire, ice, quake) each have an ink in the canvas file, each paired with its own glyph shape; they are data, not chrome.

The globe's canvas draws the same colours as solid hex twins (web/src/globe/ink.ts), because CSS cannot reach it; a test holds the two together.

### Named Rules
**The One Blue Rule.** Blue is the only chromatic accent in the chrome. Fill blue takes white text; link blue is text. Never swap them: white on #7cc0ff and #7cc0ff as a button fill both fail.
**The Word Beside the Colour Rule.** Green, amber, red and every event ink are always paired with a word or a distinct shape. A status that is only a hue does not ship.
**The 4.5 Rule.** Every text colour holds 4.5:1 over each material laid on white (enforced in styles/materials.test.ts). Tertiary label is 3:1 and only for large text and marks. Red marks and fills use --bad; red text uses --bad-text. A new fill a row or plate takes (hover, on, open) is a token the test lays text on, never a one-off value.
**The Tint Is Earned Rule.** The glass tints are darker than a stock 70 % on purpose. Do not lighten them for looks; the contrast test is the author of that number.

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

The globe is the layout: a canvas edge to edge, running on under a fixed glass header (52 px; 48 px on a phone), with chrome pinned to its corners on a 16 px gutter (10 px on narrow screens) below the header. Top left holds the search pill and the four-tab bar with its drawer (380 px wide at most). Bottom left holds the keys for whatever is drawn, one caption line naming the picture (it opens the Layers list) and, under them, the credits, which stay when a drawer hides the rest. Bottom right holds the clock's pill (44 px) with the zoom capsule above it. A card opens at the right (410 px at most) and ends above the clock, which never moves; with a card open the zoom moves to the card's left. The stylesheet loads in cascade order tokens, base, controls, shell, globe, card, pages, narrow.

Spacing steps are 8, 12, 16, 24 and 40 px; panel padding is 16 px (20 px inside the card). Content pages (Lab, Arena, About) scroll under the header on a black page with the same type and panels. Breakpoints are 1100 px, 760 px and 520 px: at 1100 px the header's strapline goes, so the header stays one line; at 760 px the card and drawers become bottom sheets from the bottom edge (56 % height, with a drag handle; full height stops just under the header), and the clock's pill moves under the tabs at the right, its popover opening downwards.

### Named Rules
**The Chrome Recedes Rule.** Chrome sits in the corners at its content width; the middle of the globe stays clear. Add a control only if it earns a corner place.
**The Quiet Landing Rule.** The landing globe is a large Earth (about 80 % of a landscape window's height, 115 % of a portrait one's width), centred in the band the chrome leaves free, in plain black, with the satellites as dots. Their names, tracks and painted strips wait for the Satellites tab or a satellite's card; event marks for the Events tab, an event's card or a closer look (below 60 % of the landing height); place names and borders fade in below 75 % of it, or while the Layers list is open. A hovered or selected satellite always keeps its own name and track, and a place sign shows only while a card is open.
**The Keyboard Path Rule.** Every mark on the globe is also reachable from a drawer list; the drawers are the keyboard route, not an extra.

## Elevation & Depth

Depth is layered glass over a live image, with a hybrid of rim and shadow. A panel is a translucent fill plus a blur (24 px, 170 % saturation), a 1 px inner rim (top highlight rgba(255, 255, 255, 0.09) and a full inset ring at 0.07) and a two-part shadow. Rows inside a panel are a 5 % white lift, not another shadow. A glass plate under the pointer thickens to the 90 % tint instead of lightening, so its text keeps 4.5:1 over white. Blur was measured on an integrated Intel GPU with vsync and the frame cap off, so a frame interval is the frame's real cost: median 4.03 against 3.93 ms solid (card and drawer, 1440 x 900 at 1x), 3.60 against 3.57 ms at 2x, and 3.90 against 3.73 ms for the phone sheet (390 x 844 at 3x). Thick panels keep the blur.

### Shadow Vocabulary
- **Rim** (`inset 0 1px 0 rgba(255,255,255,0.09), inset 0 0 0 1px rgba(255,255,255,0.07)`): on every glass panel; this is the edge.
- **Lift** (`0 10px 30px rgba(0,0,0,0.35), 0 2px 8px rgba(0,0,0,0.25)`): panels and the main action button.
- **Focus** (a 2 px white outline, 2 px offset, with a 2 px rgba(0,0,0,0.75) halo): any focused control; reads over black and white.

### Named Rules
**The Solid Fallback Rule.** Reduced transparency, more contrast, forced colours and a browser that cannot blur all replace glass with the opaque graphite panel and drop the blur. Every glass surface must work as solid.
**The Two Thicknesses Rule.** Glass is 80 % for small chrome and 90 % for the card and drawers. No third tint.
**The Rim Is the Edge Rule.** Edges are a lit inner rim, never a coloured or hard outline, and never a hard offset shadow.

## Shapes

Soft and concentric. Panels are 22 px, controls inside them 14 px, rows inside panels 10 px (the panel radius less its padding), and anything that is a choice or a field of search is a pill (999 px). Small plates and the results list sit at 18 px. The close button on a card is a circle. The brand mark and tab icons are round-capped lines; the badge marker is the one square (7 px) because shape is how it says its status.

Icons live on a 24-unit grid with a 1.75 stroke and round caps and joins, one stroke weight everywhere; only play is a filled glyph. The brand mark is a half-lit globe: a 1.5 stroke ring with its right half filled.

### Named Rules
**The Concentric Rule.** Inner radius equals outer radius minus padding. A new nested element takes the next step down (22, 14, 10), not a new number.
**The One Stroke Rule.** Icons are 24-unit, 1.75 stroke, round caps and joins, outline only. No glyph icons, no icon fonts, no mixed weights.

## Components

Quiet and tactile: soft grey fills that brighten, one blue for the thing to press, a small scale on the press itself.

### Buttons
- **Shape:** 14 px radius (pill for chips), minimum height 34 px.
- **Secondary:** Quiet Fill, Paper White text, 14px/590, padding 7 x 12. Hover goes to the stronger fill; pressed (toggled on) becomes Fill Blue with white text.
- **Primary (the main action):** Fill Blue, white text, 16px/600, Lift shadow, hover #0064d1. It may carry a second line in 13px saying what happens ("a press that says so" for the 10 m picture fetch).
- **Chip:** pill on Quiet Fill, 13px/590, padding 6 x 12.
- **Press:** transform scale(0.96) on a secondary, 0.97 on a primary, 100 ms on the ease-out curve; colour changes 160 ms. Disabled is 45 % opacity.

### Search and tabs
- **Search:** a 44 px glass pill with a leading icon. Results are a thick-glass list at 18 px radius whose selected row fills blue.
- **Tabs:** four segments on one glass pill (4 px padding, 36 px segments); the open tab is a Quiet Fill (hi) segment, so state is a shape, not only a colour. Page navigation uses the same grammar: the current page is a filled pill.

### Clock
- **Pill:** glass, 44 px, holding a clear play or pause button and the time ("14:02 UTC · Live"; away from now, "09:15 UTC 19 Nov 3 d ago"). Live is a green dot and the word. Hovered or open, the time's segment takes the stronger fill and all its words turn primary.
- **Popover:** thick glass, 22 px, 340 px at most, growing from the pill (up from the bottom right; down on a phone). It holds the time large (28px/650), the date and how far from now; the speeds as a segmented control; Now and a day back or forward; the scrubber, bright where the orbit data reaches and dim where it does not, with its end dates, and a warning sentence when the clock is out of that reach. Escape closes it first and returns focus to the time; a press elsewhere or tabbing out closes it too.

### Invitation
- **Place:** the foot of the left column, above the caption (full width at the bottom of a phone); shown on the landing view only, never with a card or a drawer open.
- **Content:** glass, 22 px. A quiet kind line ("Wildfire", "A place worth a look"), the story's title (15px/600), one line of what it is, and on a first visit "Or click anywhere on Earth.". One blue "Take me there" button; a circular close ("Not now") in the top right corner.
- **Behaviour:** the story is chosen once, when the feeds settle, so the button never changes under the pointer: an open wildfire first reported at least five days ago (largest first), else the day's strongest storm or quake, else a place worth a look. Taking it flies there and opens the card; the 10 m pictures still wait for their own press. A dismissed story is remembered in this browser and not offered again.

### Card and drawers
- **Style:** Thick glass, 22 px radius, rim and lift. Header: a circular close button, a 22 px title, a quiet kind line, then a hairline. Body: one plain lead sentence (16px), then the card's main action (ride along; see it from orbit; the latest real picture; a fire's before and after, which comes first), then readouts and passes, then "How it works", "How sure" and any list of what cannot be said yet, as disclosures with a turning chevron. No fact is dropped to make a card calm: it moves one tap deeper.
- **Motion:** the card grows from its side (scale 0.96 to 1 with a fade, 300 ms, easing out) and leaves the same way, quicker (180 ms, easing in); on a phone the sheet rises and sinks 24 px. A close waits for the exit; anything opened meanwhile cancels it.
- **Drawers:** the same thick glass under the tab bar; they grow from where they were opened (scale 0.96 to 1, 300 ms) and shrink back the same way when closed (180 ms).
- **Rows:** a 5 % white lift at 10 px radius, 10 x 12 padding, on two columns: the switch's 38 px, then the text. The title line spans both; under the switch sits the row's picture, 38 x 38 at 8 px radius with a hairline, a second label for the switch (pressing it works the switch, a screen reader hears only the title), dimmed a little while the row is off. A title's last bracket (its source and pixel) is drawn quieter, in the caption's 12px/16px secondary white, so the short name stands out; the label's text is unchanged. One line at the drawer's foot says when the pictures were made and that the globe shows the newest data.
- **Jump bar (Layers):** one line of six chips (Fire, Clouds, Photos, Map, Wind, Aircraft) stuck to the drawer's top edge, across its whole width, in the drawer's own thick glass, so rows passing under it blur away. It redraws the drawer's rim over itself, and a hairline under it fades in over the first 16 px of scroll (always shown where scroll-driven animation is missing or motion is reduced). A chip is a pill on Quiet Fill, 12px/590 in secondary white, 26 px tall from its 16 px line and padding (so it grows with its words), spaced across the line. Hover goes to the primary label and the stronger fill, and the press scales to 0.96. In forced colours a chip gets a 1px outline. Each chip is named after where it lands, never after a claim ("live", "weather"). A press scrolls only the drawer, putting the place just under the bar, and moves the focus there. The bar's height is kept as scroll padding, so the focus never stops under it. A chip's description is the place it lands on ("Photos": "The picture underneath"). A bar that would cover more than a quarter of the drawer (two lines at 400 % zoom) lets go: it sits at the list's top and scrolls away, keeps no room, and a chip lands its place at the drawer's top.
- **Section notes:** a note that runs to more than one line becomes a one-line disclosure with the rows' chevron, and its whole text, word for word, is one tap deeper. The whole text keeps the note's id, so the switches it describes still hear all of it.
- **Asking another host:** a row that asks another host names it in one short line beside its switch, before any press ("Asks view.eumetsat.int only when on"). The full sentence opens its "What it is, and how sure".
- **Under an open drawer:** the drawer reaches down to just above the credits (their measured height plus 8 px), since the corner above them is hidden while it is open.

### Switches and fields
- **Switch:** 38 x 22 pill track, round white knob; on is Fill Blue with the knob to the right (the fill blue, not link blue, for knob contrast).
- **Field:** a Quiet Fill at 10 px radius, no border, tabular figures; placeholder in secondary white. Focus is the global white ring.

### Badges and status words
A badge is a 7 px square mark plus a word in 12px/600, with no tinted capsule behind it (a tint would cost the word its 4.5:1). A status word on a card is a pill: green or red fill with black text, or a neutral fill with white text, and always says what the state is ("Imaging now").

## Do's and Don'ts

### Do:
- **Do** pair every colour that carries meaning with a word or a distinct shape.
- **Do** use Fill Blue (#0071e3) for fills and white text on it, and Link Blue (#7cc0ff) for text.
- **Do** build a new panel from Smoked Glass or Thick Smoked Glass plus the Rim and Lift, with a Graphite solid fallback.
- **Do** take the next radius down for nested elements (22, 14, 10) and a pill for choices.
- **Do** write labels, tabs and headings in sentence case, and put a kind or subtitle line beneath a title.
- **Do** keep icons to the 24-unit, 1.75-stroke, round-capped set.
- **Do** run the contrast test (styles/materials.test.ts) whenever a text colour or a material changes.
- **Do** give feedback on the press itself, and keep reduced motion to short cross-fades.

### Don't:
- **Don't** put a kicker, eyebrow, or small uppercase line above a heading.
- **Don't** use colour alone for status, and don't use --label-3 for body text or give a row or plate a fill the contrast test does not lay text on.
- **Don't** add a second accent hue, a gradient, a glow, or a hard offset shadow to chrome.
- **Don't** tint a badge behind its word, or lighten the glass tints below their tested values.
- **Don't** introduce a display face, or use the monospace outside console mode's readouts.
- **Don't** use glyph or emoji icons, or mix stroke weights.
- **Don't** put secondary or status text on a control's grey fill: on glass over white cloud only the primary label stays at 4.5:1 there.
