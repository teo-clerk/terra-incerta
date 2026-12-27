# Terra Incerta

**An Earth observatory on a live globe that says, beside everything it shows, how sure it is.**

[**Open it: teo-clerk.github.io/terra-incerta**](https://teo-clerk.github.io/terra-incerta/) ·
[ci](https://github.com/teo-clerk/terra-incerta/actions/workflows/ci.yml) ·
[MIT licence](LICENSE)

![The globe with the Sentinel fleet where it is, the strips its radars and cameras imaged in the last 12 hours, and the card of Sentinel-2C](docs/images/globe.jpg)

Click a satellite, a wildfire, a storm or any point on Earth. A card explains it in plain words, then, one step deeper,
how it works and how sure the answer is: the date of the data, its source, its licence and its error. Where the
evidence is thin, the page says so instead of guessing.

It is a static site. There is no server, no account, no cookie and no key: the visitor's browser does the work.

## What it does

- **Satellites where they are.** The Sentinels, Landsat and NASA/NOAA partners, propagated with SGP4 in the browser. Each
  paints the strip it images. A strip is drawn only while the orbit data is young enough to place it within a tenth of
  the swath's width; after that it is withdrawn, with the reason.
- **Sentinel-2 at 10 m, read in the browser.** Pick a place and the page finds its newest clear scene and streams only
  the parts of the cloud-optimised GeoTIFFs it needs, with the project's own reader: true colour, vegetation,
  shortwave infrared, and a fire's before and after with its burn severity.
- **What is happening today.** Wildfires, storms, earthquakes, launches, fire detections, clouds, rain and wind, each
  with the time it is true for.
- **What is watching a place.** The next satellite passes, the weather satellites staring at it, Galileo overhead.
- **The Lab and the Arena.** Small experiments on how evaluation goes wrong, and a benchmark protocol for
  Earth-observation embeddings.

| | |
|---|---|
| ![Palm Jumeirah in true colour, from the Sentinel-2C pass of 23 December 2026](docs/images/sentinel2-live.jpg) | ![Etna in shortwave infrared: snow in cyan, lava flows black, vegetation green](docs/images/sentinel2-infrared.jpg) |
| Sentinel-2C over Dubai, 38 hours after the pass: 4 MB streamed out of 458 MB | Etna in shortwave infrared: snow cyan, lava dark, plants green |

<sub>Pictures: contains modified Copernicus Sentinel data 2026, processed by ESA; EOxCloudless
https://cloudless.eox.at by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2016, CC BY 4.0); NASA
GIBS; orbital elements from CelesTrak.</sub>

## What is real and what is synthetic

This matters more than any feature, so it comes before the instructions.

| Part | Data |
|---|---|
| Globe, satellites, layers, events, Sentinel-2 pictures | **Real**, from the agencies and services in [SOURCES.md](SOURCES.md) |
| Orbit error model, which decides when a strip is withdrawn | **Real**: SGP4 compared with ESA precise orbits of Sentinel-1C and 1D over 21 days ([report](reports/orbits/sgp4_error.json)) |
| **Embedding Arena** | **Synthetic.** Every score comes from an invented world with planted answers. It tests the pipeline and **says nothing about the Earth, nor about AlphaEarth, Major TOM or TerraMind**, whose names label simulated stand-ins |
| Lab experiments on leakage and observer bias | **Synthetic**, the same invented world |
| Embedding search, habitat and change layers on real data | **Not built.** They need data exports that have not been made |

The Arena's rows were also run before their protocol was committed, so they are a dry run and not pre-registered. The
page says both things above its table. Row 6 (an encoder of our own) is skipped, because none is trained.

## How fresh the data is

| Data | On the published site | When it gets old |
|---|---|---|
| Orbital elements (CelesTrak) | Refreshed by a job every 3 hours | Strips are withdrawn 21 days after the elements' date |
| Launches, fires, cyclones, wind | The same job; GDACS cyclones once a day | Each file states its time, and the page says when it has nothing for the clock's time |
| Aircraft and GPS interference over Europe | The same job, as a still picture | Dropped 3 h (aircraft) and 6 h (interference) after the scan |
| Map layers, events, Sentinel-2 scenes | Asked live by the visitor's browser | Each states its own date |

GitHub's scheduled jobs can run late, and GitHub pauses them after 60 days without activity in the repository. A clone
carries sample files that age: `make refresh` renews them. Suomi NPP is listed without an orbit, because its mission
has ended and CelesTrak no longer publishes elements for it.

## Run it

Needs Python 3.12 with [uv](https://docs.astral.sh/uv/), and Node 24 or newer. No keys.

```bash
make install            # Python and web dependencies
cd web && npm run dev   # http://localhost:5173
```

```bash
make check      # lint, Python tests (coverage at least 80 %), types, web unit tests, build, credential audit
make e2e        # Playwright, in a real browser, on the built site
make refresh    # ask every feed once and rebuild (network)
make synth arena-synth lab   # rebuild the synthetic world, the Arena and the Lab's data
```

If the browser tests complain about the clock, the sample orbits are over four weeks old: run `make elements`.

## How it is built

```mermaid
graph LR
  subgraph jobs["Scheduled jobs (GitHub Actions, Python)"]
    F["feeds: CelesTrak, NASA FIRMS, NOAA,<br/>GDACS, Copernicus EMS, adsb.lol, launches"] --> V["checked, size-bounded<br/>JSON files"]
  end
  subgraph offline["Offline (Python)"]
    O["SGP4 vs precise orbits"] --> E["error model"]
    W["synthetic world"] --> A["Arena and Lab results"]
  end
  subgraph browser["Visitor's browser (TypeScript, React, CesiumJS)"]
    G["globe, cards, clock"]
    P["SGP4 and swaths"] --> G
    C["own COG reader<br/>in workers"] --> G
  end
  V --> G
  E --> P
  A --> G
  T["map tiles: NASA GIBS, EOX,<br/>Terrascope, EUMETSAT,<br/>Esri (close in)"] --> G
  S["Sentinel-2 archive on AWS<br/>via Earth Search"] --> C
```

| Path | What it is |
|---|---|
| `web/` | The site: Vite, React, TypeScript, CesiumJS without Cesium ion |
| `web/src/sentinel2/` | Scene search, the cloud-optimised GeoTIFF reader, cloud masks, burn severity |
| `web/src/satellites/` | Orbits, swaths, passes and the age gate |
| `src/eoatlas/` | Python: feeds, orbit validation, layer registry, the evaluation pipeline, an optional API |
| `configs/layers.yaml` | Every layer with its origin, producer, licence and date. The build refuses one that lacks them |
| `docs/` | [What the page promises and how each promise is tested](docs/PRODUCT.md), the [original specification](docs/SPECIFICATION.md), the [engineering plans](docs/plans/2026-11-fusion.md) with their measurements, the [errata](docs/ERRATA.md) |
| `DESIGN.md` | The interface's look and its rules |

Some choices worth a look:

- **The age limit is measured.** SGP4's error growth was fitted to 21 days of ESA precise orbits; the limit is never
  longer than the oldest age tested.
- **The browser's orbits are checked against Python's.** They must match the Vallado-verified `sgp4` package to 20 m.
- **Privacy by default.** No place leaves the browser before a press that says where it goes, and then only as a box
  about 20 km wide. A strict Content-Security-Policy lists every host.
- **Readable over anything.** The contrast test measures text on the see-through panels over white cloud, at 4.5:1 or
  better. Everything on the globe can be reached with a keyboard.
- **Wrong numbers are kept.** Tests recompute the specification's worked examples, and those that failed are in the
  errata.

## Publishing your own copy

Push to a public GitHub repository, set *Settings → Pages → Source* to **GitHub Actions**, and run the *feeds* workflow
once. *pages* builds the site and lays the newest feeds over it. *feeds* asks the sources with a read-only token and
hands its files to a separate job, which checks them before anything is published. Fresh files live on a `feeds` branch;
`main` receives new orbital elements about once a week. For a custom domain, set `EOATLAS_SITE_URL` in the *pages*
workflow. To ask Esri's close-up pictures with your own ArcGIS account, set the repository variable
`VITE_ARCGIS_API_KEY` ([how](docs/ACCOUNTS.md#arcgis-location-platform-for-the-close-up-pictures)); without it the site
asks Esri without a key, and says so.

## How it was made

I am Teo Clerici Jurado, a student of AI and data science. This is a personal project, not affiliated with ESA, NASA or
any provider named here. The code was written largely by AI coding agents under my direction: I decide what to build and
what counts as evidence. Several features are ported from [God's Eye View](THIRD_PARTY_NOTICES.md) by Bilawal Sidhu
(MIT); [PORTING.md](docs/fusion/PORTING.md) lists each one. My flood-mapping project,
[FloodFusion](https://github.com/teo-clerk/floodfusion), applies the same idea of measured trust to Sentinel-1.

## Licence

The code is [MIT](LICENSE). The data files keep their sources' terms: two of them, `gnss.json` and `aircraft.json`, are
under the share-alike ODbL 1.0. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and [SOURCES.md](SOURCES.md).
