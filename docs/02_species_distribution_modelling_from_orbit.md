# 08.02 — Species Distribution Modelling From Orbit: A Map of Animals, or a Map of Observers

> **Track**: Project 08 · **Est. time**: 5 h · **Difficulty**: 4 · **Milestone**: `P8-M2`, `P8-M4`
>
> **Prerequisites**: [`01_earth_embeddings_what_the_vectors_measure.md`](01_earth_embeddings_what_the_vectors_measure.md);
> `00_FOUNDATIONS/10_evaluation_metrics_and_uncertainty.md`, where the bootstrap and the blocking
> unit are **assumed** and not re-derived.
> **Learning objectives** — after this you can:
>
> 1. Write the likelihood of presence-only records as an inhomogeneous Poisson process.
> 2. Derive why logistic regression of presences against background points identifies the
>    slopes of the log-intensity but not its intercept, and state what the map may therefore be
>    called.
> 3. Derive how observer effort biases the fitted slopes, and how target-group background
>    cancels it, and name the price of the cancellation.
> 4. Compute the maximum achievable presence-background AUC for a stated occupied fraction.
> 5. State the sensitive-species policy the observatory enforces and the resolution it uses.
>
> **Deliverable**: the habitat baseline of `P8-M2.2`, the habitat heads of `P8-M4.3`, and the
> policy of `P8-M6.3`.

---

## 1. The claim, and why it is not enough

The tempting recipe is: download every sighting of a species, attach the embedding of each
sighting's pixel, train a classifier, and paint the result over the region. The map that comes
out is real, and it is mostly a map of where people walk with cameras. This document derives
why, and what correction is available.

**Reference numbers.**

| Quantity                                   | Symbol     | Value                                  |
| ------------------------------------------ | ---------- | -------------------------------------- |
| Occurrence records for one species         | $n$        | (from your GBIF download)              |
| Background points                          | $M$        | $\ge 10^{4}$, chosen in `P8-M4.3`      |
| Covariate vector at location $x$           | $z(x)$     | 64-dimensional embedding, or env layers |
| Study area                                 | $A$        | the region of `P8-M0.5`                |

## 2. Presence-only records as a point process

Model the locations of records as an inhomogeneous Poisson process with intensity

$$\lambda(x) = \exp\big(\alpha + \boldsymbol\beta^{\top} z(x)\big),$$

so that the expected number of records in a region $B$ is $\int_B \lambda(x)\,dx$. The
log-likelihood of records at $x_1,\dots,x_n$ is

$$\log L(\alpha,\boldsymbol\beta) = \sum_{i=1}^{n} \log\lambda(x_i) - \int_A \lambda(x)\,dx .$$

The integral is what makes the problem hard: it is over the whole region. Background points are
a Monte Carlo estimate of it.

## 3. Logistic regression with background points identifies slopes only

Pool the $n$ presences with $M$ background points drawn uniformly over $A$, and label them 1
and 0. Presences have density $f_p(x) = \lambda(x)/\Lambda$, with $\Lambda = \int_A\lambda$;
background has density $f_b(x) = 1/|A|$. By Bayes' rule,

$$\operatorname{logit} P(y = 1 \mid x) = \log\frac{n f_p(x)}{M f_b(x)}
= \underbrace{\log\frac{n\,|A|}{M\,\Lambda} + \alpha}_{\text{constant}} + \boldsymbol\beta^{\top} z(x) .$$

$$\boxed{\;\text{the slopes } \boldsymbol\beta \text{ are identified; the intercept is not}\;}$$

The constant depends on the arbitrary ratio $n/M$ and on the unknown total $\Lambda$. The
fitted surface is therefore a **relative** intensity: it ranks locations, and it cannot say
what fraction of a cell is occupied.

**The page must never call the habitat layer a probability of presence.** Its legend is
"relative habitat suitability", its colour scale is a rank, and its trust panel says why.

## 4. Observer bias, and how target-group background cancels it

Records are not drawn from $\lambda(x)$. They are drawn from $\lambda(x)\,b(x)$, where $b(x)$ is
observer effort: high near roads, towns and nature reserves. With uniform background the logit
becomes

$$\operatorname{logit} P(y=1\mid x) = \text{const} + \boldsymbol\beta^{\top} z(x) + \log b(x) .$$

If $\log b(x)$ is correlated with $z(x)$ — valleys are both roaded and wooded — the fitted
$\boldsymbol\beta$ absorbs it, and the model learns that the species likes what observers like.

**Target-group background** draws the background points from the records of *all* species in
the same group (all mammals, all birds), whose density is $\lambda_g(x)\,b(x)$ for the group's
aggregate intensity $\lambda_g$. Then

$$\operatorname{logit} P(y=1\mid x) = \text{const} + \log\frac{\lambda(x)\,b(x)}{\lambda_g(x)\,b(x)}
= \text{const} + \log\lambda(x) - \log\lambda_g(x) .$$

$$\boxed{\;b(x) \text{ cancels, at the price of modelling } \lambda/\lambda_g\;}$$

**The cancellation is exact only if the group shares the species' observer effort.** A wetland
bird and a forest mammal are observed by different people in different places; a target group
that mixes them restores the bias it was meant to remove. Rows 13 and 14 of the Arena measure
how much the correction changes each species' map, and the change itself is the finding.

## 5. Covariates: environmental layers versus embeddings

The baseline of `P8-M2.2` uses covariates you assemble and can name: land-cover fractions,
elevation, slope and one climate field. The heads of `P8-M4.3` use the 64-dimensional
embedding, which contains — in some unknown mixture — all of these and more. Two consequences:

1. The embedding head can be more accurate and is always less interpretable. The trust panel
   reports skill, not mechanism.
2. A species whose niche is set by something the embedding's inputs never saw (night-time
   temperature, a single prey species) will not be improved by the embedding, and the baseline
   may win. That is a legitimate result and goes in the failure catalogue.

## 6. Evaluation without absences

There are no true absences, so accuracy, precision and calibration in the usual sense do not
exist. Two measures are used, both on held-out spatial blocks.

**Presence-background AUC.** Background points include occupied locations, so a perfect model
cannot reach 1. If the species truly occupies a fraction $a$ of the area, the maximum
achievable AUC is `(verify against Phillips et al. 2006)`

$$\mathrm{AUC}_{\max} = 1 - \frac{a}{2} .$$

For $a = 0.2$: $\mathrm{AUC}_{\max} = 1 - 0.1 = 0.90$. **An AUC of 0.85 for a widespread species
is close to perfect; for a rare one it is mediocre.** Never compare AUCs across species.

**The continuous Boyce index.** Bin the predicted suitability; in each bin compute the ratio
$P/E$ of the fraction of held-out presences to the fraction of area. A good model has $P/E$
increasing monotonically with suitability; the index is the Spearman correlation between bin
rank and $P/E$, in $[-1, 1]$. It measures exactly what the map claims: that higher colours mean
more records than area alone would predict.

## 7. The sensitive-species policy

A habitat map for a persecuted species is a search tool for whoever is persecuting it. The
observatory therefore enforces, as requirement `R4`:

1. **Records are never displayed** for species on the sensitive list; only modelled habitat is.
2. **Habitat for listed species is displayed only after generalisation** to a coarse grid, at
   the resolution the GBIF guidance assigns to the species' category, and never finer than
   10 km `(verify the categories against Chapman 2020)`.
3. **The list is built from the national red list and the GBIF sensitivity flags**, recorded
   with its date in `SOURCES.md`.

**This policy is not optional and is not a setting.** It is checked by `P8-M6.3` on three
listed species before launch.

## 8. Time

GBIF records span decades; embeddings are annual. Fit each head on records from the years the
embeddings cover, and record how many records that discards. A species whose records are mostly
older than the earliest embedding year is modelled against a landscape it may no longer have.

---

## 9. Exercises

1. **The intercept.** Fit the same species twice with $M = 10^{4}$ and $M = 10^{5}$ uniform
   background points. Show that the slopes agree within their bootstrap intervals and the
   intercept shifts by approximately $\ln 10$. Explain the shift from §3.
2. **Bias, made visible.** Plot uniform-background suitability against distance to the nearest
   road for one species. Repeat with target-group background. Describe the difference in one
   paragraph using §4.
3. **The AUC ceiling.** For two species of very different range size, estimate $a$ from the
   literature and compute $\mathrm{AUC}_{\max}$. Rewrite your Arena interpretation so that it
   never compares raw AUC across them.
4. **The policy in practice.** Choose one listed species and state the grid size your policy
   assigns it, the number of habitat cells that survive generalisation, and what a visitor sees.
5. **The interview question.** In under two minutes, out loud, without notes: _"Is your habitat
   map a map of animals?"_ Your answer must contain observer effort, target-group background
   and the price of the correction.

---

## 10. Where to look things up

- **Warton and Shepherd (2010), "Poisson point process models solve the 'pseudo-absence
  problem' for presence-only data in ecology"**, Annals of Applied Statistics — look up the
  equivalence of §3 and its weighting conditions.
- **Fithian and Hastie (2013), "Finite-sample equivalence in statistical models for
  presence-only data"** — look up why the slopes, and not the intercept, are identified.
- **Phillips et al. (2009), "Sample selection bias and presence-only distribution models"** —
  look up target-group background and the conditions under which it removes bias.
- **Phillips, Anderson and Schapire (2006), "Maximum entropy modeling of species geographic
  distributions"** — look up the derivation of $\mathrm{AUC}_{\max}$, before you quote §6.
- **Hirzel et al. (2006), "Evaluating the ability of habitat suitability models to predict
  species presences"** — look up the continuous Boyce index and its window choice.
- **Chapman (2020), GBIF sensitive-species guidance** — look up the generalisation categories
  that §7 enforces.
- **The AlphaSDM package documentation** — look up its GBIF workflow as a reference against
  which to check your own pipeline, not as a component of it.

---

**Next**: [`03_orbits_swaths_and_the_physics_of_each_live_layer.md`](03_orbits_swaths_and_the_physics_of_each_live_layer.md)
