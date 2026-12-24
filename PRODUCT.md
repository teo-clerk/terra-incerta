# Product

<!-- impeccable:product-schema 1 -->

The design brief for Terra Incerta's web interface. The product's requirements, each with how it is verified, are
in [docs/PRODUCT.md](docs/PRODUCT.md); the current plan is [docs/plans/2026-11-fusion.md](docs/plans/2026-11-fusion.md).
The author confirmed the users, purpose, positioning, constraints, brand commitments and principles on 2026-11-21;
the operating context, evidence on hand and accessibility sections are drawn from docs/PRODUCT.md and the code.

## Platform

web

## Users

Curious strangers and Earth-observation people (ESA recruiters among them), equally: a stranger must enjoy it, an
expert must trust it. Both arrive by a shared link on a desktop browser or a phone and judge it by first sight and
by doing: is there something to click, does every visible thing explain itself, is there detail when zoomed in, do
they learn something.

## Product Purpose

A globe where everything that watches the Earth can be clicked and explained: the satellites where they really are
and what they image, today's natural events, science layers, places worth a look, and live 10 m Sentinel-2 pictures
read in the browser (true colour, vegetation, infrared, and a fire's before and after with its burn severity). The
Lab and the Arena show how the estimates were tested.

## Positioning

Nothing is shown as more certain, more recent or more official than its evidence: every orbit carries a measured
error, every layer its date, source and licence, every forecast its issue time, and where evidence is thin the page
says so instead of guessing.

## Operating Context

A static site (GitHub Pages) that runs entirely in the visitor's browser; scheduled jobs publish data files. It is
used in passing as much as studied: a visitor may stay thirty seconds or an hour.

## Capabilities and Constraints

- No key or credential in the page; no server.
- No request about a place leaves the browser before a press that says so (the Sentinel-2 consent).
- A keyboard path to everything on the globe (the drawers); colour always comes with a word or a shape.
- Every visible mark opens a plain-language card with "How it works" and "How sure" one step deeper.
- Ideas and code ported from God's Eye View (MIT) carry its notice; its name and logo are never used.

## Brand Commitments

- Name: Terra Incerta (working title).
- A calm instrument by default: always dark, one slightly see-through graphite material in soft relief (raised is
  pressable, pressed in holds something or is active), one typeface, sentence case, one blue accent; DESIGN.md is the
  system. A console mode (heads-up display, monospace readouts, sensor looks) on demand. Chosen by the author on
  2026-11-18 and 2026-11-21; the material on 2026-12-24.
- Text must stay readable over any imagery the globe can put behind it, bright snow, cloud and desert included.

## Evidence on Hand

Real data only: the fleet's orbital elements and measured error model (`web/public/data/elements.json`), NASA GIBS
layers, NASA EONET and USGS events, the Sentinel-2 archive on Element 84's Earth Search, and the Lab and Arena results
(`reports/`). The Arena currently runs on a planted synthetic world and says so. No testimonials, users or press exist;
none may be invented.

## Product Principles

1. Honest before impressive.
2. Calm first, depth on demand.
3. Every mark explains itself.

## Accessibility & Inclusion

WCAG 2.2 AA: text contrast at least 4.5:1 over the worst imagery, a visible focus ring everywhere, reduced motion and
reduced transparency honoured, and the whole globe usable from the keyboard.
