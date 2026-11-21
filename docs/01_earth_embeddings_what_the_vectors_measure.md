# 08.01 — Earth Embeddings: What Sixty-Four Numbers Measure, and What Their Similarity Does Not

> **Track**: Project 08 · **Est. time**: 5 h · **Difficulty**: 3 · **Milestone**: `P8-M1`, `P8-M4`
>
> **Prerequisites**: [`00_mission_brief_open_earth_observatory.md`](00_mission_brief_open_earth_observatory.md);
> `00_FOUNDATIONS/08_deep_learning_inductive_biases_for_eo.md` and Project 05 docs 01–02, where
> masked autoencoding and contrastive pre-training are **assumed** and not re-derived.
> **Learning objectives** — after this you can:
>
> 1. Derive the mean and variance of the cosine similarity between random unit vectors in $d$
>    dimensions, and compute its standard deviation at $d = 64$.
> 2. Compute the expected maximum null similarity over an index of $N$ cells, and explain why a
>    raw cosine must never be displayed to a visitor.
> 3. Derive the norm of an aggregated mean embedding as a homogeneity statistic, and evaluate it
>    for a two-class mixed cell.
> 4. Compute the similarity between a mixed cell and a small object's embedding as a function of
>    the object's area fraction, and state the smallest fraction a 100 m search can see.
> 5. Bound the cosine error introduced by int8 quantisation, and compare it with the null spread.
>
> **Deliverable**: the null-similarity measurement and the homogeneity band of `P8-M1.3` and
> `P8-M1.5`, and the score calibration used by every search mode of `P8-M4`.

---

## 1. The claim, and why it is not enough

Every introduction to Earth embeddings states: places that look alike have nearby vectors. This
is true. It is also insufficient in three ways that decide whether the search layer is honest.
The similarity of two random vectors is not zero in any useful sense; the maximum over a large
index is high even for noise; and aggregation to a coarser grid erases small objects in a way
that can be computed in advance. This document derives all three.

**Reference numbers.**

| Quantity                                   | Symbol          | Value                                                 |
| ------------------------------------------ | --------------- | ----------------------------------------------------- |
| AlphaEarth embedding dimension             | $d$             | 64 `[NC]`                                             |
| AlphaEarth native ground sampling          |                 | 10 m `[NC]`                                           |
| Cells over Italy at 100 m                  | $N$             | $3.02\times10^{5}\ \mathrm{km^2} \times 10^{2} = 3.02\times10^{7}$ |
| Pixels per 100 m cell                      | $n$             | 100                                                   |
| int8 levels                                |                 | 256                                                   |

## 2. What goes into each embedding

AlphaEarth Foundations summarises a **year** of multi-source observation — optical, radar,
lidar and climate inputs `[NC]` — into one vector per 10 m pixel, distributed as unit-length
vectors `(verify against the dataset card)`. Major TOM's embeddings summarise **one scene**: a
Sentinel-2 acquisition, embedded by SigLIP from three visible bands, by SSL4EO from the
multispectral bands, or by DINOv2 `[NC]`.

**The consequence is not a detail.** A query by example in a single-scene space inherits the
season, illumination and cloud-shadow state of the example scene. A vineyard embedded in
January is near bare soil; the same vineyard embedded in July is near other vineyards. An
annual embedding has, by construction, integrated that variation out. Row 8 of the Arena tests
whether integrating it out yourself, with an open encoder, recovers the advantage.

## 3. The null distribution of cosine similarity

Let $\mathbf{u}$ be uniform on the unit sphere $S^{d-1}$ and fix $\mathbf{v} = \mathbf{e}_1$ by
rotational symmetry. Then $\cos(\mathbf{u},\mathbf{v}) = u_1$. Symmetry gives
$\mathbb{E}[u_1] = 0$, and since $\sum_{i=1}^{d} u_i^2 = 1$ with every coordinate exchangeable,

$$\mathbb{E}[u_1^2] = \frac{1}{d}
\qquad\Longrightarrow\qquad
\boxed{\;\mathbb{E}[\cos] = 0,\qquad \operatorname{Var}[\cos] = \frac{1}{d}\;}.$$

At $d = 64$: $\sigma_0 = 1/\sqrt{64} = 0.125$.

**Internalise this number.** Two unrelated places in an isotropic 64-dimensional space have a
cosine similarity of $0 \pm 0.125$. A similarity of 0.25 is two standard deviations — unusual
for one pair, unremarkable among millions.

Real embeddings are not isotropic. They occupy a cone, and the mean similarity of random pairs
is positive. That makes the empirical null **higher**, not lower, than this bound, which is why
`P8-M1.5` measures it rather than assuming it.

## 4. The expected maximum over a large index

For large $d$, $u_1$ is approximately Gaussian with standard deviation $\sigma_0$. The maximum
of $N$ such draws concentrates near

$$\max_{j \le N} \cos(\mathbf{q}, \mathbf{x}_j) \approx \sigma_0 \sqrt{2 \ln N}.$$

For Italy at 100 m, $\ln N = \ln(3.02\times10^{7}) = 1.105 + 16.118 = 17.22$, so

$$\sigma_0\sqrt{2\ln N} = 0.125 \times \sqrt{34.45} = 0.125 \times 5.87 = 0.73 .$$

**A top-1 similarity of 0.73 is what pure noise produces in an index this size**, before the
anisotropy of §3 raises it further. A raw cosine on the user interface is therefore not
information. Every search mode displays a **calibrated score**: the percentile of the result's
similarity in the measured null distribution of the index, or a rank. Doc 07 §4.

> **Interview trap.** "The top result has similarity 0.81, so it is a strong match." Ask what
> the 99.99th percentile of the null is for that index. If it is 0.78, the match is barely
> distinguishable from chance.

## 5. Aggregation and the homogeneity statistic

Let a 100 m cell contain $n$ unit vectors $\mathbf{u}_i$ with mean $\mathbf{m} =
\tfrac{1}{n}\sum_i \mathbf{u}_i$. Then

$$\|\mathbf{m}\|^2 = \frac{1}{n^2}\sum_{i}\sum_{j}\mathbf{u}_i\cdot\mathbf{u}_j
= \frac{1}{n} + \Big(1-\frac{1}{n}\Big)\,\bar c,$$

where $\bar c$ is the mean pairwise cosine over $i \neq j$. Hence

$$\boxed{\;\|\mathbf{m}\| = \sqrt{\tfrac{1}{n} + \big(1-\tfrac{1}{n}\big)\bar c}\;}.$$

A homogeneous cell has $\bar c \to 1$ and $\|\mathbf{m}\| \to 1$. For a cell split evenly
between two classes with internal cosine 1 and cross-class cosine $c_x = 0$, roughly half of
all pairs are within-class, so $\bar c \approx (1 + c_x)/2 = 0.5$ and, with $n = 100$,

$$\|\mathbf{m}\| = \sqrt{0.01 + 0.99 \times 0.5} = \sqrt{0.505} = 0.71 .$$

**The norm before renormalisation is a free mixed-pixel detector.** Renormalising the mean for
cosine search discards it, so `P8-M1.3` stores it as its own band. The dossier uses it to say
"this cell is mixed" before it says anything else about the cell.

## 6. How small an object a 100 m search can see

Model a cell as an object of area fraction $f$ with embedding $\mathbf{a}$ inside a homogeneous
background $\mathbf{b}$, with $\mathbf{a}\cdot\mathbf{b} = c$. Then $\mathbf{m} = f\mathbf{a} +
(1-f)\mathbf{b}$ and

$$\cos(\mathbf{m}, \mathbf{a}) = \frac{f + (1-f)c}{\sqrt{f^2 + (1-f)^2 + 2f(1-f)c}} .$$

With $c = 0$:

| $f$  | $\cos(\mathbf{m},\mathbf{a})$                        | In units of $\sigma_0$ |
| ---- | ---------------------------------------------------- | ---------------------- |
| 0.10 | $0.10/\sqrt{0.01+0.81} = 0.110$                      | 0.9                    |
| 0.25 | $0.25/\sqrt{0.0625+0.5625} = 0.316$                  | 2.5                    |
| 0.50 | $0.50/\sqrt{0.25+0.25} = 0.707$                      | 5.7                    |

**An object covering a tenth of a 100 m cell — a thousand square metres — is below the noise
floor of a 100 m search.** This is computed, not observed, and it predicts where row 10 of the
Arena will lose to row 7: small classes such as greenhouses and small solar installations. Write
the prediction down before running the row.

## 7. Quantisation error

Store each component in $[-1, 1]$ at int8 resolution: step $\Delta = 2/255 = 0.00784$, and a
uniform rounding error of standard deviation $\Delta/\sqrt{12} = 0.00226$ per component. For a
unit query $\mathbf{q}$ and quantised $\tilde{\mathbf{x}} = \mathbf{x} + \boldsymbol{\epsilon}$,
the cosine error is $\mathbf{q}\cdot\boldsymbol{\epsilon}$, with variance
$\sum_i q_i^2 \sigma_\epsilon^2 = \sigma_\epsilon^2$, so its standard deviation is 0.00226 —
about **55 times smaller** than $\sigma_0$.

**Quantisation is not where retrieval quality is lost; aggregation is.** Row 9 measures what
dimension reduction adds to that, and the comparison with row 10 tells you which of the two
serving compromises to relax first.

## 8. Similarity is not semantics

An embedding encodes whatever its training objective rewarded. A contrastive objective that
pairs augmented views rewards invariance to the augmentations and nothing else; a masked
reconstruction objective rewards predicting texture and spectrum. Neither was trained on "this
is a solar farm". A search that returns solar farms does so because solar farms happen to be
spectrally and texturally distinctive, and a search that fails on vineyards may fail because
vineyards, at 10 m, are not distinctive in the inputs the model saw. The Arena measures which
semantics each space happens to carry; it cannot be argued from the architecture.

## 9. The linear-probe view

Every learned head in this project — the habitat model, any land-cover classifier — is a
linear probe on a frozen embedding. A probe succeeds when the property is linearly decodable
from the vector. This frames the habitat comparison of rows 13–14 precisely: they ask whether
the environmental niche of a species is linearly decodable from a year of observation of its
habitat.

---

## 10. Exercises

1. **Your null.** Using §3, predict the standard deviation of random-pair cosines for the
   SigLIP embedding width you recorded in `P8-M1.2`. Measure it on 100 000 random pairs and
   report the ratio. Argue from the ratio how anisotropic the space is.
2. **Your maximum.** Compute $\sigma_0\sqrt{2\ln N}$ for your actual cell count and compare it
   with the measured 99.99th percentile of top-1 similarities for random queries.
3. **Homogeneity in the wild.** Map $\|\mathbf{m}\|$ over one zoom window. Name the land
   surfaces with the lowest values and explain each from §5.
4. **The smallest searchable object.** Solve §6 for the $f$ at which the similarity reaches
   $3\sigma_0$ when $c = 0.2$. Convert it to square metres at 100 m.
5. **Quantisation, measured.** Quantise one year's vectors to int8 and measure the change in
   top-100 overlap for 200 queries. Compare with the prediction of §7.
6. **The interview question.** In under two minutes, out loud, without notes: _"Why does your
   search show a percentile instead of a similarity score?"_ Your answer must contain the null
   spread, the maximum over $N$, and anisotropy.

---

## 11. Where to look things up

- **The AlphaEarth Foundations paper** (arXiv 2507.22291) — look up the inputs, the annual
  aggregation and the unit-sphere output, which decide how §2 and §5 apply to the reference row.
- **Czerkawski et al., Major TOM embeddings** (arXiv 2412.05600) — look up each family's
  input bands and width, before Exercise 1.
- **Ethayarajh (2019), "How Contextual are Contextualized Word Representations?"** — look up
  the anisotropy measurement, the method §3 asks you to repeat on Earth embeddings.
- **Any text on extreme-value statistics of Gaussian maxima** — look up the
  $\sqrt{2\ln N}$ law and its correction terms, before quoting §4 to more than one significant
  figure.

---

**Next**: [`02_species_distribution_modelling_from_orbit.md`](02_species_distribution_modelling_from_orbit.md)
