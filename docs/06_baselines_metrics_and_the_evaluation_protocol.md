# 08.06 — Baselines, Metrics and the Evaluation Protocol: Every Score Is Measured Away From Its Own Neighbours

> **Track**: Project 08 · **Est. time**: 5 h · **Difficulty**: 4 · **Milestone**: `P8-M2`, `P8-M5`
>
> **Prerequisites**: [`05_layer_store_tiling_and_the_storage_budget.md`](05_layer_store_tiling_and_the_storage_budget.md);
> `00_FOUNDATIONS/10_evaluation_metrics_and_uncertainty.md`, where precision, average precision
> and the bootstrap are **assumed** and not re-derived.
> **Learning objectives** — after this you can:
>
> 1. Specify the three baselines precisely enough that two people would implement the same one.
> 2. Correct an observed retrieval precision for missing OSM labels, from an audited sample.
> 3. Compute how many same-object neighbours inflate precision at $k$ without an exclusion
>    radius, for an object of stated size.
> 4. State the habitat and change metrics and the population over which each is computed.
> 5. Compute a block-bootstrap interval for a paired difference between two Arena rows.
>
> **Deliverable**: the baselines of `P8-M2` and the committed `reports/protocol.md` of `P8-M5.1`.

---

## 1. The claim, and why it is not enough

A retrieval demo that returns forty solar farms for a solar-farm query looks like evidence. In
most cases thirty-nine of them are the query's own panels, one cell over. This document fixes
the baselines, the metrics and the protocol so that every number in the Arena is measured away
from its own neighbours and against labels whose errors have been estimated.

## 2. The three baselines

**Retrieval floor.** Per 100 m cell, from one year of clear Sentinel-2 L2A scenes: the median of
each of the twelve bands, and the 10th, 50th and 90th percentiles of NDVI and NDWI — eighteen
features, standardised over the region, searched by cosine. It is crude and it has temporal
information, which makes row 8's comparison fair.

**Habitat baseline.** Logistic regression on covariates you can name: WorldCover class
fractions in the cell, elevation and slope from Copernicus DEM, and one climate field, with
target-group background and the regularisation chosen by inner block cross-validation.

**Change baseline.** The absolute difference in annual median NDVI, and the difference in
annual minimum NBR (dNBR), between the two embedding years, each used directly as a change
score.

## 3. OSM labels and their errors

OSM is incomplete, unevenly. A retrieved cell that is a solar farm but untagged counts as a
false positive. Audit it: for three classes, inspect $n_a = 100$ retrieved "false positives" by
eye and record the fraction $q$ that are true positives. If the observed precision is
$P_{\mathrm{obs}}$, the corrected estimate is

$$\boxed{\;P_{\mathrm{corr}} \approx P_{\mathrm{obs}} + (1 - P_{\mathrm{obs}})\,q\;}.$$

With $P_{\mathrm{obs}} = 0.60$ and $q = 0.30$: $P_{\mathrm{corr}} = 0.60 + 0.40 \times 0.30 =
0.72$. **Report both numbers.** The Arena compares rows on $P_{\mathrm{obs}}$, which is biased
equally for every row; the trust panel quotes $P_{\mathrm{corr}}$ with its audit size, because
that is the closer estimate of what a visitor experiences.

## 4. Precision at k with an exclusion radius

For each class, sample $Q$ query cells from test blocks. For each query, rank all candidate
cells by calibrated score, **remove every candidate within $r_{\mathrm{ex}} = L$ of the query**
(doc 05 §7), and compute the fraction of positives among the top $k = 100$. Average precision
is computed on the same filtered ranking.

**Why the radius is not optional.** An object of area $A$ at cell size $s$ occupies $A/s^2$
cells. A 1 km² solar farm at 100 m is $10^{6}/10^{4} = 100$ cells: the query and 99 neighbours
that are, by construction, the most similar cells in the index.

$$\text{same-object neighbours} = \frac{A}{s^2} - 1 = 99 \ \text{for}\ A = 1\ \mathrm{km^2},\ s = 100\ \mathrm{m}.$$

**Without the radius, precision at 100 for large objects measures object size, not retrieval
skill.** Row 11 omits it deliberately and must score higher than row 7.

## 5. Habitat metrics

Per species, on held-out blocks: the continuous Boyce index and the presence-background AUC
(doc 02 §6). Across species, report the median and the per-species values; never average raw
AUC across species of different range size. The comparison of rows 13 and 14 is per species,
paired over the same held-out blocks.

## 6. Change metrics

Positives are cells burnt between the two years (EFFIS). Stable candidates are cells with no
recorded burn and an unchanged land-cover class `(verify which WorldCover years exist)`.
Report average precision for burnt-versus-stable, and the false-alarm rate on stable cells at the
threshold of doc 07 §6.

EFFIS maps fires above a minimum size `(verify the threshold)`; smaller burns are absent from
the positives and appear as false alarms. Audit fifty "false alarms" as in §3 and report the
fraction that are real changes. A change detector that finds unmapped small fires is not
failing, and the audit is how you show it.

## 7. The block bootstrap and paired differences

Resample test blocks with replacement $B = 1000$ times; recompute the metric on each resample.
The 2.5th and 97.5th percentiles are the interval. For a comparison between rows $i$ and $j$,
use the **same resampled block indices** for both and compute the difference on each resample:

$$\Delta^{(b)} = m_i^{(b)} - m_j^{(b)}, \qquad b = 1,\dots,B .$$

The interval of $\Delta$ is far narrower than the difference of two independent intervals,
because block-to-block variation is shared by both rows and cancels. **Every claim that one row
beats another is made from a paired interval of $\Delta$ that excludes zero, and from nothing
else.** Two overlapping marginal intervals are not evidence of equality.

## 8. The pre-registered protocol

Before any Arena row runs, commit `reports/protocol.md` containing: the split hash; the
exclusion radius; the twenty classes, the species and the change labels; the metrics and $k$;
the bootstrap $B$ and seed; the three core comparisons (rows 7–8, 13–14, 7–10) and the
direction you predict for each; and the abstention cost ratio $\kappa$ of doc 00 §6. Any later
change is appended to `reports/deviations.md` with its date and reason. This is the
floodfusion discipline, applied to a second project.

---

## 9. Exercises

1. **Your audit.** Perform the audit of §3 for three classes and report $q$ with a binomial
   interval. State which class's OSM coverage is worst in your region.
2. **Neighbour inflation.** For each of the twenty classes, estimate the median object area
   from OSM and compute the same-object neighbour count at 100 m. Predict which classes row 11
   inflates most.
3. **Paired versus marginal.** For one pair of rows, compute both the two marginal intervals and
   the paired interval of the difference. Explain the width ratio from §7.
4. **Write the protocol.** Draft `reports/protocol.md` in full, including the predicted
   direction of each core comparison.
5. **The interview question.** In under two minutes, out loud, without notes: _"Your search
   finds 95 % correct results. Why should I believe it?"_ Your answer must contain the
   exclusion radius, the OSM audit and the paired interval.

---

## 10. Where to look things up

- **Manning, Raghavan and Schütze, "Introduction to Information Retrieval"**, chapter on
  evaluation — look up precision at $k$ and average precision with ties.
- **Efron and Tibshirani, "An Introduction to the Bootstrap"** — look up the block bootstrap
  and paired resampling, before §7 is applied to a metric that is not a mean.
- **EFFIS documentation on the burnt-area product** — look up the minimum mapped fire size and
  the update cadence, which decide §6.
- **ESA WorldCover product documentation** — look up which years are available, before using
  it to define stable cells.

---

**Next**: [`07_search_index_habitat_heads_and_change_scoring.md`](07_search_index_habitat_heads_and_change_scoring.md)
