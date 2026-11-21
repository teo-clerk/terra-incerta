# Protocol — the Embedding Arena on the synthetic (planted-truth) world

> **What this is.** The pre-registered protocol of doc 06 §8, applied to the synthetic world of
> `src/eoatlas/synth/world.py`. That world **plants** every effect the Arena must recover, so this run tests
> the pipeline, not the Earth. The real-data protocol is written separately, by the author, before the first
> real row runs (`reports/protocol.md`, P8-M5.1).
>
> The runner (`src/eoatlas/evaluation/arena.py`) reads the three machine-readable lines below and refuses to
> start if the split file's hash differs. It also refuses unless this file is committed and unmodified, so
> its commit date predates every result. A dry run with `--allow-uncommitted-protocol` marks every result
> `protocol_committed: false`.

## Machine-readable

- `split_sha256`: `2eb38040cddd3c78b6975e79cd6280b00a4a98a4f2791c5d86ff1a0367a158f6`
- `exclusion_radius_m`: `13500`
- `kappa`: `5`

## The store and the split

- World: `WorldConfig()` defaults, i.e. 384 × 384 native cells of 250 m (96 km square), served level ×4
  (1 km), seed 2026. Built by `eoatlas-synth --out data/synthetic`. Every file is in `manifest.json` with
  its SHA-256.
- Block size: the largest correlogram null-crossing over the five families (`data/synthetic/correlogram.json`):
  **13.5 km**, giving 64 blocks in five folds (seed 2026). The exclusion radius equals the block size
  (doc 05 §7).

## Metrics

- Retrieval: precision at k = 100 and average precision, eleven classes, thirty fixed native query cells per
  class shared by every row, candidates within 13.5 km of the query removed before truncation (doc 06 §4).
  Cells with 0 < f < 0.5 are excluded from both positives and negatives (doc 05 §6). Macro average over
  classes.
- Habitat: continuous Boyce index (window 0.1, 101 steps) and presence-area AUC on held-out blocks, by
  five-fold block cross-fitting. Median over five species, mean over three background seeds. Target-group
  background unless the row says otherwise; M = 10 000; L2 chosen by inner block CV on training folds. Because
  this world knows the true intensity, each species also reports `truth_spearman`, a diagnostic that real data
  cannot have.
- Change: average precision of burnt (mapped, f ≥ 0.5) against stable (no mapped burn, unchanged land-cover
  analogue) cells. The false-alarm rate is measured at the α = 0.01 null threshold, cross-fitted by fold.
- Intervals: 95 % block bootstrap, B = 1000, seed 2026. Comparisons use paired resamples (doc 06 §7).

## The comparisons and the predicted direction (written before any row ran)

| Comparison | Prediction | Why the world should produce it |
| ---------- | ---------- | -------------------------------- |
| 7 − 8 retrieval | **positive** | AlphaEarth sees terrain and climate fields and has less noise; averaging a year of SSL4EO removes season and noise but not the missing inputs |
| 7 − 8 habitat | **positive or no detectable difference** | the habitat niches load on fields row 8 does not see |
| 7 − 10 retrieval | **strongly positive**, carried by greenhouses, airports and golf courses | objects below half a served cell vanish (doc 01 §6) |
| 14 − 13 Boyce | **no detectable difference**; `truth_spearman` higher under target-group background for most species | Boyce scored on biased held-out records rewards a map of observers; only the planted truth can tell |
| 11 − 7 | **positive** | each object has its own instance signature, so a query's own neighbours are its best matches |

`kappa` = 5 is a **placeholder** for this dry run. The real κ is the author's decision, defended in
writing in P8-M0 (doc 00 §6).

## Deviations

None yet. Any change is appended to `reports/synthetic/deviations.md` with its date and reason.
