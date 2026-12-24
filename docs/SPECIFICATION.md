# The specification this project was built against

Written before the code, and kept as written apart from private references. It describes the **goal**: an evaluation on
real embeddings and real labels. What exists today is the globe, on real data, and the evaluation pipeline, run only on
a synthetic world; the [README](../README.md) says which is which. Figures marked `[V]` were verified against a primary
source, `[NC]` come from a secondary source, and `(verify)` were not confirmed and are not to be cited. Worked numbers
that turned out wrong are in [ERRATA.md](ERRATA.md).

## The operational problem

The first reader is a specialist in Earth observation with a few minutes to spare. Most projects they open
contain a segmentation network, a validation IoU and a notebook. A few contain a web map. Almost none contain a
web map on which every layer the author produced states, beside the layer itself, how far it may be trusted and
under what protocol that was measured. That combination — a public instrument that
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
science of yours, and specialists have seen hundreds. The work is to add three or four layers that are
genuinely yours — embedding search, species habitat, inter-annual change, and the flood maps of
[FloodFusion](https://github.com/teo-clerk/floodfusion) — and to measure each one honestly enough that its trust panel is a scientific claim.

> **The problem statement.** Build a public, interactive observatory on a three-dimensional
> globe on which any point on Earth can be inspected, any place or species searched, and any
> change since 2017 displayed — where every layer derived from your own models carries a
> measured, spatially blocked statement of how far it may be trusted, and **no layer is ever
> presented as more certain, more recent or more official than its evidence**.

The last clause is the whole exercise. The institutional context, the two audiences, the
requirements table and the asymmetry between a missing answer and a wrong one are set out in
[`docs/00_mission_brief_open_earth_observatory.md`](00_mission_brief_open_earth_observatory.md).

### Why this is an evaluation problem and not a visualisation problem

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

## What you build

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

### The pipeline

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
  F["FloodFusion live"] --> G
  SAT["Sentinel ephemerides (SGP4)"] --> G
  T --> G
  R --> G
  H --> G
  D --> G
```

---

## Document map

Documents 00–03 are read before touching data: the mission brief, then what an embedding
measures, how habitat is inferred from presence-only records, and the physics behind every
live layer. Documents 04–09 are specifications attached to milestones. Document 10 is the
assessment.

| #   | Document                                                                                                                         | What it gives you                                                                                                                                                                                         | Milestone           |
| --- | -------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| 00  | [`docs/00_mission_brief_open_earth_observatory.md`](00_mission_brief_open_earth_observatory.md)                             | The two audiences, the product definition, requirements `R1`…`R9`, the missing-versus-wrong asymmetry, the own-model versus official-product rule, where the project sits among ESA and Copernicus services | `P8-M0`             |
| 01  | [`docs/01_earth_embeddings_what_the_vectors_measure.md`](01_earth_embeddings_what_the_vectors_measure.md)                   | The null distribution of cosine similarity in 64 dimensions, the expected maximum over a large index, the aggregated-norm homogeneity statistic, int8 quantisation error, why similarity is not semantics   | `P8-M1`, `P8-M4`    |
| 02  | [`docs/02_species_distribution_modelling_from_orbit.md`](02_species_distribution_modelling_from_orbit.md)                   | Presence-only data as an inhomogeneous Poisson process, logistic regression with background points, observer bias and its cancellation by target-group background, the Boyce index, sensitive-species policy | `P8-M2`, `P8-M4`    |
| 03  | [`docs/03_orbits_swaths_and_the_physics_of_each_live_layer.md`](03_orbits_swaths_and_the_physics_of_each_live_layer.md)     | The Sentinel-2 period from Kepler, ground-track speed and swath area rate, the TLE age limit derived from swath width, one InSAR fringe in millimetres, observation versus retrieval versus forecast          | `P8-M3`             |
| 04  | [`docs/04_data_access_licences_and_attribution.md`](04_data_access_licences_and_attribution.md)                             | The source register: access route, authentication, licence, attribution string, redistribution rule and latency for every layer; the share-alike trap; credentials discipline                              | `P8-M0`, `P8-M1`    |
| 05  | [`docs/05_layer_store_tiling_and_the_storage_budget.md`](05_layer_store_tiling_and_the_storage_budget.md)                   | Region choice, the storage arithmetic at 10 m and 100 m, the aggregation pyramid, tile formats, the embedding correlogram and the block size derived from it, the frozen split                             | `P8-M1`             |
| 06  | [`docs/06_baselines_metrics_and_the_evaluation_protocol.md`](06_baselines_metrics_and_the_evaluation_protocol.md)           | The three baselines, precision at k with neighbourhood exclusion, average precision, label-noise audit of OSM, habitat and change metrics, the block bootstrap, the pre-registered protocol                | `P8-M2`, `P8-M5`    |
| 07  | [`docs/07_search_index_habitat_heads_and_change_scoring.md`](07_search_index_habitat_heads_and_change_scoring.md)           | Exact versus approximate indices and their recall cost, the text path and the text-to-AlphaEarth bridge, the habitat head, the null-calibrated change score, the inference-only VRAM ledger                 | `P8-M4`             |
| 08  | [`docs/08_globe_application_architecture.md`](08_globe_application_architecture.md)                                         | CesiumJS, Vite and React, FastAPI; the layer registry schema; the place-dossier API contract; the frame and memory budget; time handling; the security checklist for a public endpoint                      | `P8-M3`, `P8-M6`    |
| 09  | [`docs/09_evaluation_launch_and_report.md`](09_evaluation_launch_and_report.md)                                             | Filling the Arena, writing a trust panel from a row, the public launch checklist, integrating the floodfusion live layer, the report skeleton, reproducibility from a clean clone                          | `P8-M5`, `P8-M6`    |
| 10  | [`docs/10_exercises_and_self_assessment.md`](10_exercises_and_self_assessment.md)                         | Derivations, numerical problems, debugging challenges this project produces, rapid-fire questions, an oral defence, the self-assessment rubric                                               | `P8-M6`             |


---

## Data footprint and compute

### Storage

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

## Deliverable

`P8-M6` is complete when you can hand a reviewer three things.

1. **The populated Embedding Arena** of `MILESTONES.md` §6, every learned row with a block
   bootstrap interval, and the interpretation of rows 7 against 8, 13 against 14, and 9–10
   against 7 written beneath it.
2. **The public observatory**, deployed, in which every own-model layer opens a trust panel
   whose numbers are copied from the Arena by a script rather than by hand, and every layer of
   any origin states its source, its licence and the date of the data underneath it.
3. **A 6–8 page report** in the structure of doc 09 §6, including the failure catalogue of each
   baseline and of each reference row.

The pass condition is not a retrieval precision or a habitat score. It is this: a specialist
reviewer clicks on any own-model layer, reads its trust panel, and cannot find a number on it
that was measured on data the model had already seen.
