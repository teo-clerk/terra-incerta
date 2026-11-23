# Project 08 — An Interactive Earth Observatory: Embedding Search, Habitat and Change on a Live Globe

> **Package**: `eoatlas` · **Milestones**: `P8-M0` … `P8-M6` · **Est. total**: ~110 h over 10 weeks at 11–12 h/week
> **Sensors**: AlphaEarth Foundations annual embeddings (multi-source, aggregated by Google DeepMind), Major TOM Core embeddings over Sentinel-2 L2A, Sentinel-1 InSAR via EGMS and COMET LiCSAR, Sentinel-5P TROPOMI, Copernicus DEM GLO-30, ESA WorldCover, the Sentinel fleet's own ephemerides
> **Core physics**: Keplerian ground tracks and swath geometry, SGP4 ephemeris error growth, interferometric phase as line-of-sight displacement, mixed pixels under spatial aggregation, the difference between an observation, a retrieval and a forecast
> **Core ML**: similarity search over foundation-model embeddings, text–image retrieval and a cross-space bridge, presence-only species distribution modelling with sampling-bias correction, inter-annual change scoring, quantisation and aggregation of embeddings for serving, spatially blocked evaluation of all three
> **Hardware**: RTX 4060 Laptop, 8 GB, 45 W — this project is disk- and network-bound at ingest and browser-bound at serving; the GPU is used only for inference-time embedding extraction, and the 7.6 GiB envelope binds nowhere provided the extraction batch is budgeted before the first run

> **Provenance of numbers.** Every figure below is either derived in place or carried with a
> confidence marker: `[V]` verified against a primary source, `[NC]` quoted from a secondary
> source and to be re-read before it is taught, `(verify)` not confirmed and not to be cited
> until it is. This project leans on third-party datasets whose terms and coverage change
> between releases; `P8-M0` exists partly to re-verify every one of them on the day you start.

> **Edition.** This is a compact first edition. The documents are shorter than the 400–800
> lines of `.claude/HOUSE_STYLE.md` §4.2 and are to be expanded as each milestone is worked;
> `CURRICULUM_MAP.md` §0 records this.

---

## 0. This repository: what runs today

The specification below is the course text. This section is about the code that implements it.

```bash
make install          # uv env + npm ci (Python 3.12, Node ≥ 24)
make check            # ruff, offline Python tests with coverage ≥ 80 %, web typecheck + unit tests, build, bundle audit
make synth            # the planted-truth store (data/synthetic, ~230 MB), its correlogram and frozen split
make e2e              # build the site and run the Playwright tests
cd web && npm run dev # the observatory at http://localhost:5173
cd web && npm run build && npx vite preview --host 127.0.0.1   # the built site, as the e2e tests see it
```

The feeds from outside sources (fusion phases 3 to 8) are committed samples in `web/public/data/feeds/`; the page
states their age and stops drawing a feed once it is too old (the interference map 6 h after its scan, the aircraft
3 h). Each target below asks its source once and rewrites its files there, so a preview needs a rebuild after it.
`make refresh` runs them all, then rebuilds the site. A failed feed keeps its last file and the run goes on. It ends
with one row per feed (ok, failed or skipped; CelesTrak can be partial) and exits 1 if any feed failed or was partial.
A feed that wrote its file with a source missing says so in its own warning above the rows. GDACS is skipped outside
its hours. `make refresh SKIP=air` spares adsb.lol's daily requests:

```bash
make refresh          # every feed below, then the build; SKIP=air,gdacs leaves feeds out
make feeds            # CelesTrak: the satellite catalogue and the curated elements (each URL at most once per 2 h)
make event-feeds      # launches (Launch Library 2), fire perimeters (NIFC), fire detections (FIRMS), cyclones (NHC)
make wind-feed        # NOAA GFS wind, seven forecast steps
make air-feed         # adsb.lol: the interference map and the aircraft over Europe (18 of its 500 requests a day)
make cameras-feed     # Finland's road camera list (Digitraffic); no picture is fetched
make gdacs-feed       # GDACS cyclones, only between 04:00 and 06:45 UTC
```

These rewrite committed sample files that the tests read, so put them back before a commit:
`git restore web/public/data/feeds web/public/data/elements.json`.

| Path | What it is |
|------|------------|
| `src/eoatlas/` | the package: embeddings, store, search, habitat, change, evaluation (Arena), orbits, registry, API, lab |
| `tests/test_doc_numbers.py` | every worked number in docs 00–03 and 05–07 as a test; three were wrong and are in `docs/ERRATA.md` |
| `configs/synthetic/` | the 14 Arena rows; `configs/layers.yaml` is the layer registry |
| `reports/synthetic/` | the synthetic protocol, the full 14-row run and its paired comparisons |
| `reports/orbits/sgp4_error.json` | SGP4 measured against ESA precise orbits for 21 days, which sets t* |
| `reports/s2_render.json` | the live 10 m picture timed on the real archive (desktop, and a phone slowed ×4): bytes, draw and inflate times, frames; and why the GPU renderer was not shipped (`make s2-ledger`) |
| `web/` | the globe (CesiumJS engine, no ion): a card for every satellite, live event, point and place worth a look; science layers that follow the clock, with keys and a reading under the cursor; NASA EONET and USGS events; 3D relief; the coverage paint; a place's newest clear Sentinel-2 picture streamed at 10 m from the Copernicus archive on AWS, read by the page's own cloud-optimised GeoTIFF reader (`web/src/sentinel2/`); then The Lab and the Arena page. From the fusion with God's Eye View (`docs/plans/2026-11-fusion.md`), each off until asked for: sensor looks and a real star sky; the satellite catalogue and riding a satellite; "What is watching this place?" with Sky tonight and Galileo over your head; launches, fires and cyclones; wind; evidence stories; Baltic ships, the interference map and a still of Europe's air traffic; road cameras and street photos. `docs/PRODUCT.md` says what a visitor can do and how each requirement is checked, as of 14 Nov, before the fusion |
| `SOURCES.md` | every source with licence, access and the date it was read |
| `docs/ACCOUNTS.md` | which accounts the real-data phases need, and how to create them |

**Publishing the site.** The observatory is a static site; GitHub Pages serves it with no server of ours and no
secret (`.github/workflows/pages.yml`):

1. Push this repository to GitHub as a **public** repository (both workflows that publish skip private ones).
2. In *Settings → Pages*, set *Source* to **GitHub Actions**.
3. Push to `main` (or run the *pages* workflow by hand). It builds `web/dist`, checks that no credential reached
   the bundle, and deploys to `https://<owner>.github.io/<repository>/`. The build reads the repository's name
   from the workflow, so the share preview's address and the About page's link to the source are right with no
   setting; for a custom domain, set `EOATLAS_SITE_URL` (and `EOATLAS_REPO_URL`) in the workflow's environment.
4. The *feeds* workflow refreshes, every three hours, the curated satellites' orbital elements (committed to
   `main`) and the other feeds (kept on a `feeds` branch, replaced by one commit each time, with the download cache
   that keeps CelesTrak's once-per-update rule on a fresh runner): the satellite catalogue, launches, fire perimeters
   and detections, NHC cyclones, the GFS wind, the air scan (interference map and aircraft) and the road camera
   list; GDACS has its own daily run at 04:07 UTC. Each outside feed is its own step, and one that fails keeps its
   last file. It then starts the *pages* workflow again, which lays the feeds over the site; so the swaths never age
   out on the published site. The other feeds are only as fresh as the last run that reached them: one whose step
   fails keeps ageing, and the aircraft, dropped 3 h after their scan, can go blank late in a cycle. It runs as two
   jobs: *fetch* installs the project and asks the sources with a read-only token; *publish* installs nothing, checks
   the files it is handed, commits, replaces the `feeds` branch and starts *pages*. Only *publish* holds the two
   write permissions (contents, to commit; actions, to start *pages*); an organisation that caps workflow tokens at
   read must allow them. Until the first run, the committed samples in `web/public/data/feeds/` are served, and the
   page states their age.
5. A mistyped address gets the site's own `404.html`, which links back to the globe (it does not redirect, so a
   custom domain whose address was not set cannot loop). `robots.txt` allows everything; the share preview is
   `og.png`, redrawn by `node scripts/brand-images.mjs` from `web/`.

To check a build before publishing: `cd web && GITHUB_REPOSITORY=<owner>/<repository> npm run build`, then
`npx vite preview` and open the printed address; the share tags in `dist/index.html` then carry the Pages address.

Nothing else is configured: the page reads only open services straight from the visitor's browser, as its
Content-Security-Policy (`web/vite.config.ts`) lists them. At landing the page may contact only the map tiles
(EOX, Terrascope, OpenStreetMap, NASA GIBS), AWS Terrain Tiles for the relief, NASA EONET and USGS
(`web/e2e/landing.spec.ts` fails on any other). The rest are asked only after a press or switch that names them: Element 84 Earth Search and
the Sentinel-2 bucket on AWS (the 10 m pictures), EUMETSAT's view service (Meteosat), Digitraffic (Baltic ships and
Finland's road camera pictures) and Panoramax with IGN's photo storage (street photos).

**Deviations from the text, recorded rather than hidden:**

- The SGP4 error curve is measured by propagating elements **backward** over 21 days of archived precise orbits,
  not forward over seven. This gives the same error-versus-age law without waiting, and t* is capped at the
  oldest age actually measured.
- The frozen split is stored as canonical **JSON** with its SHA-256, not Parquet.
- Major TOM embeddings are **per fragment** (2.24 km or 3.84 km), not per 100 m cell. The real-data protocol
  must fix a common evaluation unit for rows 2–4 and 8 before they run. The synthetic world simulates per-cell
  vectors.
- The globe uses Cesium's engine (`CesiumWidget`) rather than its `Viewer`. The Viewer's widgets bundle Knockout,
  which evaluates strings, and the page's Content-Security-Policy forbids that. The clock controls are our own.
- Row 6 is skipped and recorded as skipped: Project 05 has no trained encoder yet.
- The place dossier of doc 08 is the **point card**, one of four card kinds (satellite, event, point, place worth
  a look) that open from the globe. Passes are plain rows inside the cards rather than a full-width board.
- The landing globe is quiet (docs/plans/2026-11-fusion.md, phase 1): a large Earth with the satellites as dots and
  one invitation to today's story. Names, tracks, painted strips, event marks and place names wait for a tab, a card
  or a closer look; the clock is a pill whose popover holds the speed, the day steps and the scrubber. The point card asks the optional `/dossier` API for its evidence sections when `VITE_API_URL`
  is set, and says plainly which sections need it when the static site runs alone.

---

## 1. The operational problem

A researcher at ESA Φ-lab in Frascati is reading internship applications. Each one links to a
portfolio, and each portfolio gets a few minutes. Most of them contain a segmentation network,
a validation IoU and a notebook. A few contain a web map. Almost none contain a web map on which
every layer that the applicant produced states, beside the layer itself, how far it may be
trusted and under what protocol that was measured. That combination — a public instrument that
anyone can use, and an evaluation that a specialist cannot fault — is rare, and it is what this
project builds.

The second reader is not a specialist at all. It is a member of the public who opens the page,
sees the Earth in three dimensions with the Sentinel satellites crossing it in real time, clicks
on their own town, and asks three questions: what is here, what has changed, and what lives
here. Every answer the page gives is drawn from Copernicus and ESA data products, from openly
released foundation-model embeddings, or from a model you trained. The visitor cannot tell
these apart unless the page tells them, and a confident wrong answer about their own house is
remembered far longer than a missing one.

The tension between the two readers is the project. The public wants an answer at every pixel;
the specialist wants to know which of those answers would survive a spatially blocked test. A
viewer that shows only official products satisfies neither: it is pretty, it contains no
science of yours, and Φ-lab has seen hundreds. The work is to add three or four layers that are
genuinely yours — embedding search, species habitat, inter-annual change, and your Project 01
flood maps — and to measure each one honestly enough that its trust panel is a scientific claim.

> **The problem statement.** Build a public, interactive observatory on a three-dimensional
> globe on which any point on Earth can be inspected, any place or species searched, and any
> change since 2017 displayed — where every layer derived from your own models carries a
> measured, spatially blocked statement of how far it may be trusted, and **no layer is ever
> presented as more certain, more recent or more official than its evidence**.

The last clause is the whole exercise. The institutional context, the two audiences, the
requirements table and the asymmetry between a missing answer and a wrong one are set out in
[`docs/00_mission_brief_open_earth_observatory.md`](docs/00_mission_brief_open_earth_observatory.md).

### 1.1 Why this is an evaluation problem and not a visualisation problem

|                          | A visualisation project                                  | This project                                                                                                                                  |
| ------------------------ | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| What is built            | A globe that renders other people's products             | A globe whose distinctive layers are outputs of estimators you fitted, each with a measured error                                            |
| What a reviewer checks   | Whether it loads and looks good                          | Whether the retrieval precision, habitat skill and change detection figures were measured on spatial blocks the model never saw              |
| Dominant error mode      | Rendering bugs, stale tiles                              | Spatial autocorrelation inflating every score, sampling bias in citizen-science records, and stale data presented as live                     |
| What "correct" means     | It looks like the reference viewer                       | Each trust panel reports a number with an interval, the protocol that produced it, and the date of the data underneath it                     |

The consequence is structural. The globe is the delivery vehicle, and it is engineered to a
budget (doc 08). The science is in the Embedding Arena of `MILESTONES.md` §6, which compares
openly released European embeddings against Google DeepMind's AlphaEarth under one protocol,
fixed before any row runs.

---

## 2. What you build

> **The scientific question this project exists to answer.** Under one spatially blocked
> protocol, a matched storage budget and identical labels, **do openly released European
> Earth-observation embeddings (Major TOM's SigLIP, SSL4EO and DINOv2 sets; TerraMind) match
> AlphaEarth Foundations' annual embeddings on place retrieval, species habitat modelling and
> inter-annual change detection — and where AlphaEarth wins, is the gain explained by its
> multi-source annual aggregation rather than by its architecture?** The second half is
> testable: an open encoder averaged over a year of clear Sentinel-2 scenes is the control arm
> (row 8 of §6), and if it closes most of the gap, the answer is "temporal aggregation", not
> "Google's model".

One pipeline, three artefacts.

1. **An analysis-ready layer store** over one region: AlphaEarth embeddings for two years,
   the matching Major TOM embeddings, an aggregation pyramid with a homogeneity statistic,
   OpenStreetMap retrieval labels for twenty classes, GBIF occurrence downloads with their
   DOIs, EFFIS burnt-area perimeters as change labels, and a **frozen spatial-block split**.
2. **Three non-learned baselines you must beat**: raw-reflectance features for retrieval, an
   environmental-layer model for habitat, and NDVI/dNBR differencing for change — each with a
   failure catalogue. They are the floors that every learned row of the Arena is compared
   against (`MILESTONES.md` `P8-M2`, row 1 of §6).
3. **The Embedding Arena and the observatory**: the fourteen-row ablation grid of
   `MILESTONES.md` §6, and the public globe whose own-model layers display the Arena's numbers
   in their trust panels.

### 2.1 The pipeline

```mermaid
graph TD
  A["AlphaEarth annual embeddings<br/>(Earth Engine export, 2 years)"] --> S["Layer store<br/>aggregation pyramid · int8 · homogeneity"]
  B["Major TOM embeddings<br/>(SigLIP, SSL4EO, DINOv2)"] --> S
  C["Own encoder / TerraMind<br/>(inference on the 4060)"] --> S
  L1["OSM labels · 20 classes"] --> K["Frozen spatial-block split"]
  L2["GBIF occurrences + DOIs"] --> K
  L3["EFFIS burnt areas"] --> K
  S --> K
  K --> R["Retrieval: example, text, text-to-AlphaEarth bridge"]
  K --> H["Habitat: logistic head, target-group background"]
  K --> D["Change: inter-annual distance, null-calibrated"]
  R --> E["Embedding Arena<br/>MILESTONES §6"]
  H --> E
  D --> E
  E --> T["Trust panels"]
  O["Official layers<br/>EGMS · LiCSAR · S5P · CAMS · WorldCover · DEM"] --> G["Globe (CesiumJS)<br/>layers · place dossier · search · time slider"]
  F["Project 01 floodfusion live"] --> G
  SAT["Sentinel ephemerides (SGP4)"] --> G
  T --> G
  R --> G
  H --> G
  D --> G
```

---

## 3. Document map

Documents 00–03 are read before touching data: the mission brief, then what an embedding
measures, how habitat is inferred from presence-only records, and the physics behind every
live layer. Documents 04–09 are specifications attached to milestones. Document 10 is the
assessment.

| #   | Document                                                                                                                         | What it gives you                                                                                                                                                                                         | Milestone           |
| --- | -------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| 00  | [`docs/00_mission_brief_open_earth_observatory.md`](docs/00_mission_brief_open_earth_observatory.md)                             | The two audiences, the product definition, requirements `R1`…`R9`, the missing-versus-wrong asymmetry, the own-model versus official-product rule, where the project sits among ESA and Copernicus services | `P8-M0`             |
| 01  | [`docs/01_earth_embeddings_what_the_vectors_measure.md`](docs/01_earth_embeddings_what_the_vectors_measure.md)                   | The null distribution of cosine similarity in 64 dimensions, the expected maximum over a large index, the aggregated-norm homogeneity statistic, int8 quantisation error, why similarity is not semantics   | `P8-M1`, `P8-M4`    |
| 02  | [`docs/02_species_distribution_modelling_from_orbit.md`](docs/02_species_distribution_modelling_from_orbit.md)                   | Presence-only data as an inhomogeneous Poisson process, logistic regression with background points, observer bias and its cancellation by target-group background, the Boyce index, sensitive-species policy | `P8-M2`, `P8-M4`    |
| 03  | [`docs/03_orbits_swaths_and_the_physics_of_each_live_layer.md`](docs/03_orbits_swaths_and_the_physics_of_each_live_layer.md)     | The Sentinel-2 period from Kepler, ground-track speed and swath area rate, the TLE age limit derived from swath width, one InSAR fringe in millimetres, observation versus retrieval versus forecast          | `P8-M3`             |
| 04  | [`docs/04_data_access_licences_and_attribution.md`](docs/04_data_access_licences_and_attribution.md)                             | The source register: access route, authentication, licence, attribution string, redistribution rule and latency for every layer; the share-alike trap; credentials discipline                              | `P8-M0`, `P8-M1`    |
| 05  | [`docs/05_layer_store_tiling_and_the_storage_budget.md`](docs/05_layer_store_tiling_and_the_storage_budget.md)                   | Region choice, the storage arithmetic at 10 m and 100 m, the aggregation pyramid, tile formats, the embedding correlogram and the block size derived from it, the frozen split                             | `P8-M1`             |
| 06  | [`docs/06_baselines_metrics_and_the_evaluation_protocol.md`](docs/06_baselines_metrics_and_the_evaluation_protocol.md)           | The three baselines, precision at k with neighbourhood exclusion, average precision, label-noise audit of OSM, habitat and change metrics, the block bootstrap, the pre-registered protocol                | `P8-M2`, `P8-M5`    |
| 07  | [`docs/07_search_index_habitat_heads_and_change_scoring.md`](docs/07_search_index_habitat_heads_and_change_scoring.md)           | Exact versus approximate indices and their recall cost, the text path and the text-to-AlphaEarth bridge, the habitat head, the null-calibrated change score, the inference-only VRAM ledger                 | `P8-M4`             |
| 08  | [`docs/08_globe_application_architecture.md`](docs/08_globe_application_architecture.md)                                         | CesiumJS, Vite and React, FastAPI; the layer registry schema; the place-dossier API contract; the frame and memory budget; time handling; the security checklist for a public endpoint                      | `P8-M3`, `P8-M6`    |
| 09  | [`docs/09_evaluation_launch_and_report.md`](docs/09_evaluation_launch_and_report.md)                                             | Filling the Arena, writing a trust panel from a row, the public launch checklist, integrating the floodfusion live layer, the report skeleton, reproducibility from a clean clone                          | `P8-M5`, `P8-M6`    |
| 10  | [`docs/10_exercises_and_esa_interview_assessment.md`](docs/10_exercises_and_esa_interview_assessment.md)                         | Derivations, numerical problems, debugging challenges this project produces, rapid-fire questions, the Φ-lab interview simulation, the self-assessment rubric                                               | `P8-M6`             |

> All eleven documents are present in a compact first edition. Read 00–03 before touching
> data; treat 04–09 as specifications to consult at the milestone they are attached to; work
> document 10 last, out loud and against a clock.

---

## 4. Prerequisites

**Hard prerequisites.**

| Foundation module                                    | Why you need it here                                                                                                                                                  |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `00_FOUNDATIONS/01_orbits_and_mission_geometry.md`   | Without it the satellite layer is an animation rather than an ephemeris, and you cannot say when a drawn footprint has drifted far enough to mislead (doc 03 §4).       |
| `00_FOUNDATIONS/04_sar_physics_from_first_principles.md` | The ground-motion and earthquake layers are interferometric; without phase-to-range you will label a line-of-sight velocity as subsidence (doc 03 §6).            |
| `00_FOUNDATIONS/05_geodesy_crs_and_resampling.md`    | AlphaEarth, Major TOM, EGMS and the globe use different grids; a silent half-pixel shift between them corrupts every label join (doc 05 §4).                          |
| `00_FOUNDATIONS/07_cloud_native_eo_stac_cog_zarr.md` | Serving tiles to a browser is byte-range reading by another name; without it the layer store is a set of files nobody can stream (doc 05 §5).                          |
| `00_FOUNDATIONS/10_evaluation_metrics_and_uncertainty.md` | Every trust panel is a bootstrap interval over blocks; without the blocking unit the Arena reports autocorrelation, not skill (doc 06 §7).                        |

**Soft prerequisites.** Project 01, because its live flood maps become a layer of the globe and
its basin-blocking habit is reused here as the spatial block. Project 05, because its encoder is
the fourth contender in the Arena (row 6); without it, row 6 is skipped and recorded as skipped.
Fluency in TypeScript and React is assumed for the application half and is not taught here.

**Place in the curriculum.** This is a **public-engagement track**, taken after Projects 01 and
05 and before or alongside `06_SYNTHESIS_AND_CAREER/`. It is the only project whose deliverable
is used by people who are not reviewers, which is why its trust panels carry more weight than
any report section.

---

## 5. Timeline

| Week | Milestones        | Reading            | Work                                                                                       | Hours |
| ---- | ----------------- | ------------------ | ------------------------------------------------------------------------------------------ | ----- |
| 1    | `P8-M0`           | Docs 00, 04        | Product definition, requirements, source register, region and disk budget                  | 10    |
| 2–3  | `P8-M1`           | Docs 01, 05        | Earth Engine export, Major TOM subset, pyramid, labels, correlogram, frozen split           | 22    |
| 4    | `P8-M2`           | Docs 02, 06        | Three baselines and three failure catalogues                                               | 12    |
| 5–6  | `P8-M3`           | Docs 03, 08        | Globe shell, satellite layer validated against precise orbits, dossier API, layer registry | 20    |
| 7    | `P8-M4`           | Doc 07             | Indices, text path and bridge, habitat heads, change score, own-encoder extraction          | 16    |
| 8    | `P8-M5`           | Docs 06, 09        | The Arena: all fourteen rows, block bootstrap, interpretation                              | 14    |
| 9–10 | `P8-M6`           | Docs 09, 10        | Trust panels, launch, report, reproducibility, oral defence                                | 16    |

**Slack.** The Earth Engine export of `P8-M1` runs unattended and its wall-clock time depends on
the export queue, not on you; launch it on the first evening of week 2. GBIF downloads are
asynchronous jobs that complete in minutes to hours `(verify)`. Neither is counted in the hours
above.

---

## 6. Data footprint and compute

### 6.1 Storage

The reference region is Italy, about $3.02\times10^{5}\ \mathrm{km^2}$ `(verify against ISTAT)`.
At 10 m there are $10^{4}$ pixels per square kilometre. Estimates to be replaced by
measurements:

| Artefact                                   | Arithmetic                                                                    | Size          |
| ------------------------------------------ | ----------------------------------------------------------------------------- | ------------- |
| AlphaEarth, one year, 10 m, int8           | $3.02\times10^{5} \times 10^{4} \times 64\ \mathrm{B}$                        | ≈ 193 GB      |
| AlphaEarth, one year, 100 m, int8          | $3.02\times10^{5} \times 10^{2} \times 64\ \mathrm{B}$                        | ≈ 1.9 GB      |
| AlphaEarth, two years, 100 m, int8         | $2 \times 1.9\ \mathrm{GB}$                                                   | ≈ 3.9 GB      |
| AlphaEarth, 10 m, three zoom windows       | $3 \times 2500\ \mathrm{km^2} \times 10^{4} \times 64\ \mathrm{B}$            | ≈ 4.8 GB      |
| Major TOM subset, Italy                    | measured in `P8-M1.2`; depends on the grid-cell count and the embedding width | (measure)     |
| Labels, GBIF, EFFIS, split                 | vector data                                                                   | < 1 GB (est.) |
| **Working set**                            |                                                                               | **≈ 10 GB plus the Major TOM subset** |

**The verdict.** Italy at 10 m does not belong on a laptop disk and does not belong in a
browser; Italy at 100 m does. The 10 m data is held only for a few zoom windows, and the
pyramid of doc 05 §3 serves everything else.

### 6.2 GPU

The GPU extracts embeddings for TerraMind and the Project 05 encoder; nothing is trained on it
except, optionally, a small adapter. Result cells ship empty.

| Experiment                              | Params  | Batch | Peak VRAM (est.)                     | Wall clock |
| --------------------------------------- | ------- | ----- | ------------------------------------ | ---------- |
| TerraMind embedding extraction          | (look up) | (from ledger) | (from `tools/vram/memory_estimator.py`) |            |
| Project 05 encoder extraction           | (P5)    | (from ledger) | (from ledger)                        |            |
| Annual-mean control arm (row 8)         | as P5   | (from ledger) | (from ledger)                        |            |

Inference runs under `torch.inference_mode()` with bf16 autocast, so no gradients and no
optimizer state are held, and the ledger reduces to parameters plus one batch of activations
(doc 07 §8). bf16 rather than fp16 is retained here for a project-specific reason: the
extracted embeddings are later L2-normalised over the channel axis, and a sum of squares over
hundreds of activations of magnitude above $\sqrt{65504/d}$ overflows fp16's range before the
square root is taken.

---

## 7. Repository layout

```
08_INTERACTIVE_EARTH_OBSERVATORY/
├── README.md                     This file.
├── MILESTONES.md                 P8-M0 … P8-M6, the Arena grid, the summary.
├── docs/                         Documents 00–10 (compact first edition).
├── src/eoatlas/                  ‹pending› Python: ingest, store, indices, heads, evaluation, API.
│   ├── ingest/                   ‹pending› Earth Engine export, Major TOM, GBIF, OSM, EFFIS.
│   ├── store/                    ‹pending› Pyramid, quantisation, homogeneity, split.
│   ├── search/                   ‹pending› Indices, text path, bridge.
│   ├── habitat/                  ‹pending› Background sampling, logistic head.
│   ├── change/                   ‹pending› Inter-annual distance, null calibration.
│   ├── evaluation/               ‹pending› Metrics, block bootstrap, Arena runner.
│   └── api/                      ‹pending› FastAPI: search, dossier, layer registry.
├── web/                          ‹pending› Vite + React + CesiumJS globe.
├── tests/                        ‹pending› The specification.
├── configs/                      ‹pending› base.yaml + row01 … row14.
└── notebooks/                    ‹pending› Exploration and error analysis only.
```

> `web/` is a deliberate departure from the layout of `.claude/HOUSE_STYLE.md` §0, which has no
> front-end. It holds no Python and is not on the `pytest` path. The package name `eoatlas` is
> added to `pyproject.toml` (three places) and the `Makefile` in the same pass that creates
> `src/eoatlas/`, and not before.

---

## 8. Deliverable

`P8-M6` is complete when you can hand a reviewer three things.

1. **The populated Embedding Arena** of `MILESTONES.md` §6, every learned row with a block
   bootstrap interval, and the interpretation of rows 7 against 8, 13 against 14, and 9–10
   against 7 written beneath it.
2. **The public observatory**, deployed, in which every own-model layer opens a trust panel
   whose numbers are copied from the Arena by a script rather than by hand, and every layer of
   any origin states its source, its licence and the date of the data underneath it.
3. **A 6–8 page report** in the structure of doc 09 §6, including the failure catalogue of each
   baseline and of each reference row.

The pass condition is not a retrieval precision or a habitat score. It is this: a Φ-lab
reviewer clicks on any own-model layer, reads its trust panel, and cannot find a number on it
that was measured on data the model had already seen.

**Start here**: [`MILESTONES.md`](MILESTONES.md), then
[`docs/00_mission_brief_open_earth_observatory.md`](docs/00_mission_brief_open_earth_observatory.md).
