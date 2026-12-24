# 08.10 — Assessment: Exercises and the Φ-lab Interview Simulation

> **Track**: Project 08 · **Est. time**: 6 h · **Difficulty**: 4 · **Milestone**: `P8-M6`
>
> **Prerequisites**: documents [`00`](00_mission_brief_open_earth_observatory.md) to
> [`09`](09_evaluation_launch_and_report.md) of this project, and a filled Arena.
> **Learning objectives** — after this you can:
>
> 1. Produce, without notes, the five derivations on which the observatory's honesty rests.
> 2. Solve numerical problems with real mission and store numbers, carrying units.
> 3. Diagnose the bugs this project actually produces from their symptoms alone.
> 4. Defend the Arena, the trust panels and the served-versus-evaluated gap under questioning.
>
> **Deliverable**: a self-assessment rubric scored honestly, and the oral defence of `P8-M6.7`.

---

## 0. How to use this document

Part A is pen and paper. Part B needs a calculator. Part C is worked by reading the symptom,
writing your diagnosis, and only then opening the procedure. Part D is two minutes per question,
out loud. Part E is a timed simulation with someone else asking. Score yourself on §6 after
Part E, not before.

---

## 1. Part A — Pen-and-paper derivations

**A1. The null of cosine similarity.** (a) Show $\mathbb{E}[\cos] = 0$ for uniform unit vectors
in $d$ dimensions. (b) Show $\operatorname{Var}[\cos] = 1/d$. (c) Evaluate at $d = 64$ and
$d = 768$. (d) State the approximate maximum over $N$ draws. (e) Explain why anisotropy makes
the empirical null higher than (d).

**A2. The aggregated norm.** (a) Expand $\|\tfrac1n\sum_i\mathbf{u}_i\|^2$. (b) Express it in
terms of the mean pairwise cosine. (c) Evaluate for a homogeneous cell and an even two-class
cell with orthogonal classes. (d) State what renormalisation discards. (e) Propose one other use
of the statistic in the dossier.

**A3. What presence-background regression identifies.** (a) Write the inhomogeneous Poisson
log-likelihood. (b) Derive the logit of the pooled presence-background classifier. (c) Show the
intercept absorbs $n/M$ and $\Lambda$. (d) State the consequence for the legend. (e) State what
additional data would identify the intercept.

**A4. Target-group background.** (a) Write the record density with observer effort $b(x)$.
(b) Show the bias term in the uniform-background logit. (c) Show its cancellation with
target-group background. (d) State the assumption the cancellation requires. (e) Give a species
pair for which that assumption fails.

**A5. The element age limit.** (a) State the error model. (b) Derive $t^{*}$ from a swath
tolerance. (c) Convert a 25 km along-track error to a timing error for Sentinel-2. (d) Explain
why the Sentinel-1 swath edge cannot be computed from $h\tan\theta$. (e) State what the UI does
beyond $t^{*}$.

---

## 2. Part B — Numerical problems

**B1.** Compute the orbital period of Sentinel-3 from its handbook altitude, in minutes, to
three significant figures.

**B2.** Compute the swath area rate of Sentinel-1 IW in km² s⁻¹, and the time to cover Spain.

**B3.** For an index of $5\times10^{6}$ cells at $d = 64$, compute the expected maximum null
similarity in the isotropic model.

**B4.** For $c = 0.2$, find the area fraction $f$ at which a small object's cell reaches
$3\sigma_0$ similarity at $d = 64$, and convert it to m² at 100 m.

**B5.** Compute the standard deviation of the cosine error from int8 quantisation of both
vectors, and its ratio to $\sigma_0$.

**B6.** A species occupies 35 % of the region. Compute $\mathrm{AUC}_{\max}$.

**B7.** An EGMS Basic point shows $-6$ mm/yr in line of sight at $\theta = 34°$. Assuming purely
vertical motion, compute the vertical rate, and state why the assumption may be false.

**B8.** With $\kappa = 4$, compute the abstention threshold, and the fraction of queries that
abstain if the Arena reliability curve crosses it at the 97th calibrated percentile and
calibrated scores of top results are uniform over the upper 10 %.

---

## 3. Part C — Debugging challenges

### C1. Every class retrieves almost perfectly

> **Symptom.** Precision at 100 exceeds 0.95 for fifteen of twenty classes, including the
> retrieval floor.

<details>
<summary><strong>Diagnostic procedure</strong></summary>

1. Check whether the exclusion radius is applied before or after truncation to $k$ (doc 06 §4).
2. Count, for one query, how many of the top 100 lie within $L$ of it.
3. Compare with the same-object neighbour count for the class's median object size.

**Most likely**: the exclusion radius is not applied, and the scores measure object size.
</details>

### C2. The habitat map traces the road network

> **Symptom.** Suitability is highest along valleys and motorways for a forest mammal.

<details>
<summary><strong>Diagnostic procedure</strong></summary>

1. Confirm which background the head was fitted with (doc 07 §5).
2. Plot suitability against distance to roads for uniform and target-group background (doc 02 §4).
3. Check that the target group shares the species' observers.

**Most likely**: uniform background, so observer effort has been learned as habitat.
</details>

### C3. The north is never suitable

> **Symptom.** Every habitat model, for every species, rates the Alps lower than the evidence
> suggests.

<details>
<summary><strong>Diagnostic procedure</strong></summary>

1. Check the projection in which background points were sampled (doc 05 §4).
2. Compare background density per true km² between north and south.

**Most likely**: background sampled uniformly in Web Mercator, oversampling the north by
about $\sec^2\varphi$.
</details>

### C4. The footprint is in the wrong place by tens of kilometres

> **Symptom.** A week after deployment, drawn Sentinel-2 footprints no longer match the
> acquisitions in the archive.

<details>
<summary><strong>Diagnostic procedure</strong></summary>

1. Read the epoch of the elements the browser is propagating.
2. Check the API's element refresh schedule and its cache.
3. Check that the age gate compares against $t^{*}$ and not a constant (doc 03 §4).

**Most likely**: the element cache stopped refreshing and the age gate was not enforced.
</details>

### C5. Greenhouses are invisible at country scale

> **Symptom.** Greenhouse search works in the 10 m zoom window and returns nothing useful at
> 100 m.

<details>
<summary><strong>Diagnostic procedure</strong></summary>

1. Compute the median greenhouse area fraction per 100 m cell.
2. Compare the predicted similarity with $\sigma_0$ using doc 01 §6.
3. Inspect the homogeneity band over known greenhouse areas.

**Most likely**: not a bug — the mixed-pixel limit, predicted by doc 01 §6, and reported by
row 10.
</details>

### C6. A trust panel disagrees with the report

> **Symptom.** The change layer's panel shows an average precision 0.04 higher than the report.

<details>
<summary><strong>Diagnostic procedure</strong></summary>

1. Run the panel-versus-result test of doc 09 §4.
2. Check whether the panel reads the evaluated row or the served row.
3. Check the generation date of the panel against the latest result file.

**Most likely**: the panel was generated from the evaluated configuration (row 7) rather than
the served one (row 10), or was not regenerated after a re-run.
</details>

---

## 4. Part D — Rapid-fire questions

1. What does a calibrated score mean on this page?
2. Why is a raw cosine never shown?
3. What is the block size, and how was it chosen?
4. What is the exclusion radius, and why does it equal the block size?
5. Why is the store in EPSG:3035?
6. What does the homogeneity band measure?
7. Why is the habitat legend not a probability?
8. What does target-group background cancel, and what does it cost?
9. What is the continuous Boyce index?
10. Why is AUC never compared across species?
11. What is the difference between an observation, a retrieval and a forecast?
12. What does one C-band fringe correspond to?
13. When may a ground-motion layer be labelled vertical?
14. What is the element age limit for Sentinel-1 in your deployment?
15. Why is the Major TOM-derived index licensed differently from the AlphaEarth-derived one?
16. Why are CC-BY-NC GBIF records excluded or isolated?
17. What does row 8 test?
18. What does row 10 measure, and why is it on every panel?
19. Why must row 11 score higher than row 7?
20. What is logged when a visitor clicks, and at what precision?

---

## 5. Part E — The Φ-lab technical interview simulation

Three rounds of fifteen minutes, with the observatory open.

**Round 1 — The page.** The interviewer clicks a point you have not prepared and asks you to
explain every dossier entry, including any that abstained. Expect: origin classes, data dates,
the homogeneity band, the ground-motion product level.

**Round 2 — The Arena.** The interviewer asks whether AlphaEarth beats the open European
embeddings. Expect: rows 7 and 8 with paired intervals, the temporal-aggregation hypothesis,
the leakage row, and what you would run next with a second region.

**Round 3 — The public.** The interviewer plays a journalist, then a conservation officer, then
a homeowner who is upset by the ground-motion layer. Expect: the sensitive-species policy, the
relative-suitability legend, the line-of-sight caveat, and the privacy notice.

---

## 6. Self-assessment rubric

| Skill                                                       | 1                              | 3                                         | 5                                                              |
| ----------------------------------------------------------- | ------------------------------ | ----------------------------------------- | -------------------------------------------------------------- |
| ★ Explaining the null of cosine similarity                  | Cannot state it                | States $1/d$                              | Derives it and the maximum over $N$, and names anisotropy       |
| Mixed pixels under aggregation                              | Unaware                        | Knows small objects vanish                | Computes the visible fraction and predicts row 10              |
| ★ Presence-only identifiability                             | Calls the map a probability    | Knows the intercept is lost               | Derives it and writes the legend from it                       |
| ★ Observer bias                                             | Unaware                        | Names target-group background             | Derives the cancellation and its failure case                  |
| Spatial blocking                                            | Random split                   | Uses blocks                               | Derives the block size from a correlogram                      |
| ★ Neighbour inflation in retrieval                          | Unaware                        | Uses an exclusion radius                  | Computes the inflation and shows it with row 11                |
| Paired comparisons                                          | Compares marginal intervals    | Uses paired differences                   | Explains why paired intervals are narrower                     |
| Orbital geometry                                            | Animates satellites            | Propagates SGP4                           | Derives and enforces the age limit                             |
| InSAR layer semantics                                       | Labels LOS as vertical         | Knows LOS                                 | Explains product levels and the two-geometry decomposition     |
| Licensing                                                   | "It is open"                   | Lists licences                            | Resolves both share-alike traps and the NC records             |
| ★ The served-versus-evaluated gap                           | Unaware                        | Reports row 7                             | Puts row 10 on every panel and explains the gap                |
| Public-endpoint security and privacy                        | Unvalidated routes             | Validation and rate limits                | Adds coordinate-precision logging and a privacy notice         |
| Communicating uncertainty to the public                     | Shows numbers only             | Shows intervals                           | Abstains below a defended threshold and explains it in plain language |

Starred rows are those an interviewer probes first. A score below 3 on any starred row means the
corresponding milestone is not closed.

---

## 7. Where to look things up

- **Documents 01, 02 and 03 of this project** — look up the derivations of Part A before you
  check your answers.
- **`06_SYNTHESIS_AND_CAREER/docs/04_technical_interview_preparation.md`** — look up the
  general defence rubric, of which §6 is the project-specific extension.
- **Your `reports/protocol.md` and `reports/deviations.md`** — look up what you committed to,
  before Round 2 asks whether you changed it.

---

**Next**: [`../../06_SYNTHESIS_AND_CAREER/README.md`](../../06_SYNTHESIS_AND_CAREER/README.md)
