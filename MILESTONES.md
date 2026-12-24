# Milestones `P8-M0` … `P8-M6`

> **Package**: `eoatlas` · **Est. total**: ~110 h directed work + a few GPU-hours of inference (to be measured)
> **Prerequisite**: [`README.md`](README.md).
> **Rule**: a milestone is closed by its **acceptance criterion**, not by elapsed time and
> not by the code existing. Every criterion below is either a passing test, a measured
> number, or a written argument you could defend under questioning.

---

## 0. How to use this file

Each milestone has four parts.

| Part                       | What it is                                                                                                                 |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| **Objective**              | One sentence. What is true at the end that was not true at the start.                                                      |
| **Tasks**                  | The work. Numbered so you can reference `P8-M1.4` in a commit message.                                                     |
| **Acceptance criterion**   | The binary gate. Demonstrable, not self-assessed.                                                                          |
| **Comprehension question** | Answered from memory, out loud, in under two minutes. This is the part that tests understanding under questioning; it is not optional. |

**On the comprehension questions.** The failure mode of this project is not "the globe does
not load". It is "the globe loads beautifully, the solar-farm search returns forty correct
results, and the student cannot say how many of them are the query's own neighbours". A
specialist reader will open the page and ask exactly that.

**Ordering.** `P8-M1` is the critical path: the Earth Engine export is queued and slow, and
nothing in the Arena exists until the store and the split exist. Launch the export on the first
evening of week 2. `P8-M3` (the globe shell) depends only on `P8-M0` and can be built while the
export runs; it is the natural work for the waiting days.

**Test markers.** Tests for unimplemented skeletons will be marked `xfail` once `src/eoatlas/`
and `tests/` are authored. A green run at the start of a milestone and a green run at the end
mean different things. Read the summary line (`N xfailed`), not the colour.

---

## `P8-M0` — A product definition, a source register, and a licence you can publish under

> **Est.**: 10 h · **Week**: 1 · **Difficulty**: 2 · **GPU**: none

This milestone is mostly writing, and it is the one that prevents the project from being taken
offline in week 9 because a layer was redistributed under terms that forbid it.

**Objective.** A written product definition, requirements `R1`…`R9`, a complete source register
with licences and attribution strings, a chosen region, and a disk budget, all committed.

**Tasks.**

1. Write the **product definition paragraph**: who the two audiences are, what the visitor can
   do in the first thirty seconds, and what the page must never do. Doc 00 §3.
2. Adopt or amend requirements `R1`…`R9` of doc 00 §5, and for each one write the test or
   measurement that will show it is met.
3. Build `SOURCES.md`: one row per layer with access route, authentication, licence,
   attribution string, redistribution rule, latency and the date you verified it. Doc 04 §2.
   Every `[NC]` and `(verify)` marker in docs 00–05 that concerns a source is resolved here.
4. Decide the **share-alike question** for Major TOM (CC-BY-SA) before any derived artefact
   exists: which of your published files inherit the licence, and is that acceptable? Doc 04 §4.
5. Fix the region and the three 10 m zoom windows; write the disk budget with your own areas.
   Doc 05 §2.
6. Choose the public name of the observatory. Check that it is not the name of an existing EO
   service or platform. The package name stays `eoatlas`.

**Acceptance criterion.**
`SOURCES.md` exists with no empty licence or attribution cell; the product definition and the
requirements with their verification methods exist; the disk budget sums to less than the free
space you measured with `df`.

**Comprehension question.**
_Your observatory shows a CAMS dust layer beside your own change layer. A visitor asks which of
the two is "satellite data". Answer precisely, and say what the page must display so that they
never have to ask._

---

## `P8-M1` — The analysis-ready layer store and a split that does not leak

> **Est.**: 22 h · **Weeks**: 2–3 · **Difficulty**: 4 · **GPU**: none (export- and disk-bound)

This is the longest, least glamorous and most consequential milestone. A half-pixel shift
between the AlphaEarth grid and the OSM rasterisation created here is discovered three weeks
later as a retrieval precision that is mysteriously ten points too low.

**Objective.** A versioned layer store over the region — embeddings, pyramid, labels — with a
frozen spatial-block assignment derived from the measured correlogram of the embeddings.

**Tasks.**

1. Export AlphaEarth embeddings for two years (an early year and the latest available) over the
   region at 100 m, and at 10 m over the zoom windows. Record the asset ID, the years and the
   export parameters in the store manifest. Doc 05 §3.
2. Extract the Major TOM embeddings that intersect the region, for every embedding family you
   will compare. Record the grid-cell count and the embedding width; replace the `(measure)`
   cell of "Storage" in docs/SPECIFICATION.md.
3. Build the aggregation pyramid: renormalised mean vectors per cell, int8 quantisation, and the
   **aggregated-norm homogeneity statistic** stored as its own band. Doc 01 §5, doc 05 §3.
4. Rasterise twenty OSM classes onto the 100 m grid with a stated area-fraction rule; download
   GBIF occurrences for the chosen species and target groups, recording each download DOI;
   download EFFIS burnt-area perimeters for the two years. Doc 05 §6, doc 04 §5.
5. Measure the **embedding correlogram** — mean cosine similarity as a function of separation —
   and derive the block size from the distance at which it reaches the empirical null. Doc 05 §7.
6. Freeze the block assignment to disk with its hash. Doc 05 §8.

**Acceptance criterion.**
The manifest lists every artefact with its checksum; a coordinate round trip between the store
grid and the label grid is below $10^{-6}$ degrees; the block size is justified by a correlogram
figure on disk; the split file exists and its hash is recorded in the milestone record.

> If your correlogram never reaches the null within a hundred kilometres, do not shrink the
> block to keep enough blocks. Report it: the region is too small for an honest block split at
> this resolution, and the remedy is a second region, not a smaller block.

**Comprehension question.**
_Your blocks are 40 km. A reviewer says that a solar farm in block A and one in block B, 41 km
apart, are still near-duplicates in embedding space because the panels came from the same
manufacturer. Is that leakage? Defend your answer._

---

## `P8-M2` — The baselines you must beat, and where each one fails

> **Est.**: 12 h · **Week**: 4 · **Difficulty**: 3 · **GPU**: none

**Objective.** Three non-learned baselines with measured scores under the frozen protocol and a
written failure catalogue for each.

**Tasks.**

1. **Retrieval floor**: per-cell Sentinel-2 band means and NDVI/NDWI quantiles, standardised,
   cosine search. Score precision at 100 with neighbourhood exclusion on all twenty classes.
   Doc 06 §2, §4.
2. **Habitat baseline**: a logistic model on environmental layers you assemble yourself
   (WorldCover class fractions, elevation, slope, and one climate field), with target-group
   background. Score the continuous Boyce index on held-out blocks. Doc 02 §5, doc 06 §5.
3. **Change baseline**: NDVI and dNBR differencing between the two years, scored by average
   precision against EFFIS perimeters. Doc 06 §6.
4. **Audit the labels**: for three retrieval classes, inspect a hundred "false positives" by
   eye and record the fraction that are true positives missing from OSM. Doc 06 §3.
5. Write the **failure catalogue**: at least six named failure modes across the three tasks,
   each with a map tile showing it and a mechanism from docs 01–03.

**Acceptance criterion.**
All three baselines scored with block-bootstrap intervals, the OSM label-error estimate recorded
for three classes, and the failure catalogue written with image evidence.

> If the retrieval floor exceeds 0.8 precision at 100 on most classes, check the neighbourhood
> exclusion before you celebrate. Without it, the nearest cells to a solar farm are the rest of
> the same solar farm.

**Comprehension question.**
_Your environmental-layer habitat model scores well for the wolf and badly for a wetland bird.
Give one mechanism from sampling bias and one from the grid resolution that could each explain
the gap, and say which measurement would separate them._

---

## `P8-M3` — A globe that tells the truth about time and place

> **Est.**: 20 h · **Weeks**: 5–6 · **Difficulty**: 4 · **GPU**: none

**Objective.** A running globe with terrain, the Sentinel fleet propagated from current
two-line elements with an enforced age limit, a layer registry carrying provenance for every
layer, and a place-dossier endpoint returning three sources.

**Tasks.**

1. Stand up the application shell: Vite, React and CesiumJS in `web/`; FastAPI in
   `src/eoatlas/api/`. Doc 08 §§2–3.
2. Propagate the Sentinel fleet with SGP4 from current elements and draw each swath. Validate
   the propagated position against a precise orbit product for one Sentinel-1 day, and plot the
   error against element age over seven days. Doc 03 §4.
3. Derive the **element age limit** from that plot and the swath width, and make the UI stop
   drawing a footprint, with a visible reason, beyond it. Doc 03 §4.
4. Implement the layer registry schema of doc 08 §4. Every layer declares its origin
   (`official`, `own-model`, `forecast`), licence, attribution and data date; the UI renders
   all four.
5. Implement the place dossier for three sources — latest clear Sentinel-2 view, WorldCover
   class, EGMS vertical velocity — with the contract of doc 08 §5.
6. Measure the frame time over a ten-second orbit animation with three layers active. Doc 08 §6.

**Acceptance criterion.**
The SGP4-versus-precise-orbit error curve is on disk; the derived age limit is enforced in the
UI; every registered layer renders its origin, licence and date; the dossier returns three
sources for any land point in the region; the measured median frame time meets the budget of
doc 08 §6.

**Comprehension question.**
_A visitor in Rome sees Sentinel-2 drawn passing overhead at 10:40 local time and checks the
real acquisition later: it was imaged, but the footprint you drew was 30 km to the west. Which
of your design decisions failed, and how would your age limit have caught it?_

---

## `P8-M4` — Search, habitat and change under the laptop envelope

> **Est.**: 16 h · **Week**: 7 · **Difficulty**: 4 · **GPU**: light (inference only; budgeted in `P8-M4.5`)

**Objective.** Working retrieval (by example, by text, and by the text-to-AlphaEarth bridge),
habitat heads for the chosen species, and a null-calibrated change score, each callable from
the API.

**Tasks.**

1. Build an exact inner-product index over the 100 m store and one approximate index; measure
   the approximate index's recall at 100 against the exact one. Doc 07 §2.
2. Implement the text path over the Major TOM SigLIP embeddings, and the **bridge**: text to
   the top Major TOM cells, then their AlphaEarth vectors as seeds for an example search.
   Doc 07 §3.
3. Fit the habitat head: L2-regularised logistic regression on the 64-dimensional embedding,
   with uniform and with target-group background. Doc 07 §5, doc 02 §4.
4. Implement the change score $1-\cos(\mathbf{e}_{t_1},\mathbf{e}_{t_2})$ and calibrate it
   against the null distribution measured on cells labelled stable. Doc 07 §6.
5. Write the **inference VRAM ledger** for TerraMind and the own encoder (not trained yet) **before** the
   first extraction, then measure `torch.cuda.max_memory_allocated()`. Doc 07 §8.
6. Measure query latency for each search mode at the 95th percentile. Doc 07 §7.

**Acceptance criterion.**
Approximate-index recall at 100 recorded; all three search modes return results through the API;
habitat heads fitted for at least five species; the change score's false-alarm rate on stable
cells at the chosen threshold recorded; predicted and measured peak VRAM agree within 15 %.

**Comprehension question.**
_The bridge returns vineyards for "vineyard" in Tuscany and returns nothing useful in Sicily.
The Major TOM text search alone does better in Sicily. Give the mechanism, and say what it tells
you about which space the meaning lives in._

---

## `P8-M5` — The Embedding Arena and the ablation grid

> **Est.**: 14 h · **Week**: 8 · **Difficulty**: 5 · **GPU**: light

**Objective.** Every row of §6 run under the frozen protocol, with block-bootstrap intervals and
a written interpretation of the three scientific-core comparisons.

**Tasks.**

1. Commit `reports/protocol.md` **before** any row runs: the split hash, the metrics, the
   exclusion radius, the bootstrap procedure and the comparisons you will test. Doc 06 §8.
2. Run rows 1–14. Doc 09 §2.
3. Compute block-bootstrap intervals and paired differences for rows 7 against 8, 13 against
   14, and 9–10 against 7. Doc 06 §7.
4. Confirm that the leakage row (row 11) scores higher than its reference. Doc 06 §4.
5. Write the interpretation beneath the table. Doc 09 §3.

**Acceptance criterion.**
`reports/protocol.md` has a commit date earlier than every result file; the table of §6 is
filled; row 11 exceeds row 7; the three paired differences are reported with intervals and a
sentence each.

> If row 11 does not score higher than row 7, your neighbourhood exclusion or your block split
> is not doing what you think. Stop and fix it before interpreting anything else.

**Comprehension question.**
_Row 8 — the open encoder averaged over a year — closes most of the gap to AlphaEarth on habitat
but not on retrieval. What does that tell you about what each task needs from an embedding?_

---

## `P8-M6` — The observatory in public, the report, and the defence

> **Est.**: 16 h · **Weeks**: 9–10 · **Difficulty**: 3 · **GPU**: none

**Objective.** The observatory deployed with trust panels generated from the Arena, the
floodfusion live layer integrated, the report written, and the project reproducible from a
clean clone.

**Tasks.**

1. Generate every trust panel from the Arena result files by script. Doc 09 §4.
2. Integrate the FloodFusion (https://github.com/teo-clerk/floodfusion) live flood layer with its own trust panel. Doc 09 §5.
3. Apply the sensitive-species policy of doc 02 §7 and verify it on three listed species.
4. Run the public launch checklist of doc 09 §5 in full.
5. Write the 6–8 page report. Doc 09 §6.
6. Reproduce one Arena row from a clean clone and record the difference. Doc 09 §7.
7. Work doc 10 out loud against a clock.

**Acceptance criterion.**
The site is reachable at a public URL; no trust-panel number differs from its Arena source file;
the launch checklist is complete; the report exists; the clean-clone reproduction matches the
recorded row within its interval.

**Comprehension question.**
_A journalist screenshots your habitat map for a protected species and publishes it as "where
the animals are". What did you do, before launch, to make that headline false, and is it
enough?_

---

## 6. The required ablation table

**Protocol.** The split is the frozen spatial-block assignment of `P8-M1.6`; nothing is tuned on
test blocks. Retrieval is scored as precision at 100 and average precision over twenty OSM
classes, with every result inside the exclusion radius of doc 06 §4 removed. Habitat is scored
with the continuous Boyce index and the presence-background AUC on held-out blocks. Change is
scored as average precision against EFFIS perimeters. Intervals are 95 % block-bootstrap
intervals with 1000 resamples (doc 06 §7). Learned habitat heads use three seeds. Storage is the
on-disk size of the served representation for the region; query latency is the 95th percentile
over 200 queries after 20 warm-up queries, on a warm machine. Result cells ship empty.

| #   | Configuration                                                           | Purpose — the question the row answers                                       | P@100 | AP  | Boyce | Change AP | Storage | p95 ms |
| --- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ----- | --- | ----- | --------- | ------- | ------ |
| 1   | Raw reflectance features + NDVI/NDWI quantiles; env-layer habitat; dNBR | The floor. Is anything learned at all?                                       |       |     |       |           |         |        |
| 2   | Major TOM SigLIP, text query                                            | How far does language alone get you on 10 m RGB?                             |       |     | —     | —         |         |        |
| 3   | Major TOM SigLIP, example query                                         | The same space, queried by example                                           |       |     |       |           |         |        |
| 4   | Major TOM SSL4EO (multispectral), example query                         | Do the extra bands matter for retrieval?                                     |       |     |       |           |         |        |
| 5   | TerraMind embeddings, example query                                     | The European multimodal foundation model                                     |       |     |       |           |         |        |
| 6   | Own encoder (not trained yet), example query                            | Your own encoder, under the same protocol                                    |       |     |       |           |         |        |
| 7   | **AlphaEarth, example query (reference)**                               | The reference                                                                |       |     |       |           |         |        |
| 8   | Row 4 encoder averaged over a year of clear scenes                      | **Is AlphaEarth's advantage temporal aggregation?**                          |       |     |       |           |         |        |
| 9   | Row 7, int8 and PCA to 16 dimensions                                    | What does compression for serving cost?                                      |       |     |       |           |         |        |
| 10  | Row 7, served at 100 m aggregation                                      | **The operational case: what the visitor actually gets**                     |       |     |       |           |         |        |
| 11  | Row 7 without neighbourhood exclusion; habitat on a random split        | **The leakage row. Expect an inflated score.**                               |       |     |       |           |         |        |
| 12  | Text-to-AlphaEarth bridge                                               | Can text reach a space that has no text encoder?                             |       |     | —     | —         |         |        |
| 13  | AlphaEarth habitat head, uniform background                             | Habitat without bias correction                                              | —     | —   |       | —         |         |        |
| 14  | AlphaEarth habitat head, target-group background                        | **Does correcting observer bias change the map?**                            | —     | —   |       | —         |         |        |

Row 11 must score higher than row 7. If it does not, your exclusion radius or your block split
is not doing what you think.

**Rows 8, 10 and 14 are the scientific core of the project.** Row 8 against row 7 decides the
scientific question of "What you build" in docs/SPECIFICATION.md. Row 10 against row 7 is the gap between the model you
evaluated and the model the public uses. Row 14 against row 13 decides whether a habitat map
built from citizen-science records is a map of animals or a map of observers.

**Interpretation you must write, in prose, beneath the table**: what the 7−8 gap means for the
claim that AlphaEarth's architecture is superior; what the 7−10 gap means for every trust panel
on the public site; and what the 13−14 difference means, species by species, for the habitat
layer.

---

## 7. Milestone summary

| ID      | Objective                                                        | Gate                                                              | Est. h  | GPU h            |
| ------- | ---------------------------------------------------------------- | ----------------------------------------------------------------- | ------- | ---------------- |
| `P8-M0` | Product definition, source register, region, disk budget         | `SOURCES.md` complete; budget fits measured free space            | 10      | 0                |
| `P8-M1` | Layer store and frozen block split                               | Manifest, round trip, correlogram-justified block size            | 22      | 0                |
| `P8-M2` | Three baselines and their failure catalogues                     | Scores with intervals; OSM label audit                            | 12      | 0                |
| `P8-M3` | Globe shell with honest ephemerides and provenance               | Error curve; enforced age limit; frame budget met                 | 20      | 0                |
| `P8-M4` | Search, habitat, change; inference ledger                        | Recall measured; VRAM within 15 %                                 | 16      | (measure)        |
| `P8-M5` | The Arena                                                        | Protocol predates results; row 11 > row 7                         | 14      | (measure)        |
| `P8-M6` | Public launch, report, reproduction, defence                     | Scripted trust panels; checklist; clean-clone match               | 16      | 0                |
| **Total** |                                                                |                                                                   | **110** | **(measure)**    |

The GPU column is left to be measured because every GPU hour in this project is inference, and
its wall-clock time depends on how many cells you embed, which `P8-M0.5` fixes.

---

## 8. Where to look things up

- **AlphaEarth Foundations dataset card** on the Earth Engine catalogue — look up the current
  year range, the band names, the unit-length property and the licence text, before
  `P8-M1.1` fixes the years you export.
- **The AlphaEarth Foundations paper** (arXiv 2507.22291) — look up which inputs feed the
  embedding and how annual aggregation is performed, because row 8 is designed to test exactly
  that.
- **Czerkawski et al., "Global and Dense Embeddings of Earth: Major TOM Floating in the Latent
  Space"** (arXiv 2412.05600) — look up the embedding families, the grid and the fragment
  scheme, before `P8-M1.2` decides which families to extract.
- **Roberts et al. (2017), "Cross-validation strategies for data with temporal, spatial,
  hierarchical, or phylogenetic structure"**, Ecography — look up the argument for blocking,
  and why the block size follows from the autocorrelation range.
- **Phillips et al. (2009), "Sample selection bias and presence-only distribution models"**,
  Ecological Applications — look up target-group background, which row 14 implements.
- **Chapman (2020), "Current Best Practices for Generalizing Sensitive Species Occurrence
  Data"**, GBIF — look up the generalisation rules that `P8-M6.3` applies.
- **Vallado et al. (2006), "Revisiting Spacetrack Report #3"** — look up the SGP4 reference
  implementation and its test vectors, before `P8-M3.2` trusts any propagator.

---

**Next**: [`docs/00_mission_brief_open_earth_observatory.md`](docs/00_mission_brief_open_earth_observatory.md)
