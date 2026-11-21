# 08.00 — Mission Brief: An Open Earth Observatory That Says How Far to Trust It

> **Track**: Project 08 · **Est. time**: 3 h · **Difficulty**: 2 · **Milestone**: `P8-M0`
>
> **Prerequisites**: [`README.md`](../README.md), [`MILESTONES.md`](../MILESTONES.md)
> **Learning objectives** — after this you can:
>
> 1. Name the two audiences of the observatory and state the one thing each will check first.
> 2. Distinguish an official product, an own-model layer and a forecast, and state what the
>    page must display for each.
> 3. Place the observatory among the Copernicus services, the ESA Climate Change Initiative and
>    Φ-lab's foundation-model work, and say what it adds that they do not.
> 4. Convert the asymmetry between a wrong answer and a missing answer into an **abstention
>    threshold**, and compute it for a stated cost ratio.
> 5. State requirements `R1`…`R9` and the measurement that verifies each.
>
> **Deliverable**: the product definition paragraph, the requirements with their verification
> methods, and the cost-ratio justification of milestone `P8-M0`.

---

## 1. Two readers, one page

The observatory has two readers who want opposite things from it. The **visitor** wants an
answer at every point on Earth, immediately, in plain language. The **reviewer** — the Φ-lab
researcher reading your application — wants to know which of those answers would survive a
spatially blocked test, and will open the page specifically to look for the layer that
overstates itself.

Every design decision in this project is a negotiation between them. The visitor's demand is
met by breadth: many layers, a place dossier, three kinds of search. The reviewer's demand is
met by a small number of layers that are yours, each carrying a trust panel generated from a
pre-registered evaluation. Neither half is optional. A breadth-only viewer contains no science;
an evaluation-only report reaches nobody.

## 2. Where this sits among existing services

The observatory is not a competitor to any operational service, and it must never present
itself as one. It is a personal, open, explained instrument built on top of them.

| Service or programme                       | What it provides                                                     | How the observatory uses it                                  |
| ------------------------------------------ | -------------------------------------------------------------------- | ------------------------------------------------------------ |
| Copernicus Land Monitoring Service         | EGMS ground motion `[NC]`, land-cover and other pan-European layers  | Official layers in the dossier and on the globe              |
| Copernicus Atmosphere Monitoring Service   | Analyses and forecasts of composition, dust and smoke                | A **forecast** layer, labelled as such                       |
| Copernicus Emergency Management Service    | Rapid mapping, Global Flood Monitoring, EFFIS fire products          | Comparison for your flood layer; EFFIS as change labels      |
| ESA Climate Change Initiative              | Climate data records for essential climate variables `[NC]`          | Official climate layers (biomass, sea ice, sea level)        |
| ESA Φ-lab and partners: Major TOM          | Open embeddings of the Sentinel archive `[NC]`                       | Contenders in the Arena; the text-search space               |
| Google DeepMind: AlphaEarth Foundations    | Annual 64-dimensional embeddings at 10 m `[NC]`                      | The reference row of the Arena                               |
| Destination Earth `(verify current scope)` | Digital-twin infrastructure of the European Commission with ESA, ECMWF and EUMETSAT | Context for the interview: the observatory is a small, transparent instance of the same idea |

**What it adds.** None of the services above publishes a head-to-head evaluation of open
European embeddings against AlphaEarth under one blocked protocol, and none puts that
evaluation beside the layer a member of the public is looking at. That is the contribution.

## 3. The product definition

Write this paragraph yourself in `P8-M0.1`. It must answer three questions, in this order.

1. **The first thirty seconds.** The visitor sees the Earth with terrain and the Sentinel fleet
   crossing it. They click a point and receive a dossier: the latest clear view, what the land
   is, whether the ground is moving, what changed since the earliest year in the store, which
   species are likely, which places elsewhere look most similar, and when each Sentinel next
   passes overhead.
2. **The three searches.** By text, by example, and by species — and, for change, by example of
   a change.
3. **What the page must never do.** Present a forecast as an observation, a relative suitability
   as a probability of presence, a stale ephemeris as a live one, or an own-model layer as an
   official product.

## 4. The origin rule

Every layer belongs to exactly one of three origin classes, and the class is rendered on the
layer itself, not in a help page.

| Origin      | Definition                                                                 | Examples                                         | What the page displays                              |
| ----------- | -------------------------------------------------------------------------- | ------------------------------------------------ | --------------------------------------------------- |
| `official`  | A product released by an agency or service, shown as released              | WorldCover, EGMS, Sentinel-5P columns, LiCSAR    | Producer, licence, data date                        |
| `own-model` | The output of an estimator you fitted or configured                        | Search results, habitat, change, floodfusion     | Producer, licence, data date, **trust panel**       |
| `forecast`  | A numerical model's prediction, possibly assimilating observations         | CAMS dust and smoke                              | Producer, licence, **forecast issue and valid time** |

> **Interview trap.** "Sentinel-5P NO₂ is an observation." It is a **retrieval**: a column
> density inferred from measured radiance through an air mass factor that depends on assumed
> profiles (Project 04). On this page it is `official`, because the retrieval is the agency's,
> but your dossier text must not call it a measurement of what the visitor breathes. Doc 03 §5.

## 5. Requirements

Adopt or amend in `P8-M0.2`. Each requirement has a verification method; a requirement without
one is a wish.

| ID   | Requirement                                                                                         | Verification                                                 |
| ---- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `R1` | Every layer renders its origin, producer, licence and data date                                     | Registry schema test; visual check of every layer            |
| `R2` | Every own-model layer opens a trust panel whose numbers are generated from Arena result files        | Script diff between panel and result file is empty           |
| `R3` | No satellite footprint is drawn from elements older than the derived age limit                      | `P8-M3.3`; unit test on the age gate                         |
| `R4` | No sensitive-species record or habitat cell is shown below its generalisation resolution            | `P8-M6.3` on three listed species                            |
| `R5` | The place dossier responds within the latency budget of doc 08 §6 at the 95th percentile           | Load test, 200 requests after warm-up                        |
| `R6` | The globe meets the frame budget of doc 08 §6 with three layers active on the development machine   | `P8-M3.6`                                                    |
| `R7` | No credential reaches the client; every API route is rate-limited and validates its input bounds    | Security checklist of doc 08 §8                              |
| `R8` | One Arena row is reproducible from a clean clone within its interval                                | `P8-M6.6`                                                    |
| `R9` | An attribution panel lists every source with its required attribution string                        | Diff against `SOURCES.md`                                    |

## 6. Missing versus wrong: the abstention threshold

A dossier entry can be shown or withheld. Let the cost of showing a wrong answer be $C_w$ and
the cost of withholding be $C_m$, and let the layer's estimated probability of being correct at
this point be $p$. Showing has expected cost $(1-p)\,C_w$; withholding costs $C_m$. Show only if

$$(1-p)\,C_w < C_m \quad\Longleftrightarrow\quad p > 1 - \frac{C_m}{C_w} .$$

Writing the cost ratio as $\kappa = C_w / C_m$,

$$\boxed{\;p^{*} = 1 - \frac{1}{\kappa}\;}$$

is the abstention threshold.

At $\kappa = 5$ — a wrong statement about a visitor's own house judged five times as damaging
to trust as a blank entry — the threshold is $p^{*} = 1 - 1/5 = 0.80$. At $\kappa = 2$ it is
$0.50$; at $\kappa = 10$, $0.90$.

**The threshold is a design decision, not a statistic.** You choose $\kappa$ and defend it in
writing in `P8-M0`; the Arena then tells you, per layer, at which score the probability of being
correct crosses $p^{*}$. Where it never does, the layer shows "not enough evidence here" rather
than an answer. That sentence, displayed often, is a feature that the reviewer will notice.

## 7. What success looks like

For the visitor: they find their own town, learn something true they did not know, and see
where the page does not know. For the reviewer: every own-model number they can click on was
measured on blocks the model never saw, the protocol predates the results, and the gap between
the evaluated configuration and the served one (row 10 of `MILESTONES.md` §6) is reported
rather than hidden.

---

## 8. Exercises

1. **Your cost ratio.** Choose $\kappa$ for three dossier entries — ground motion, habitat and
   change — and compute $p^{*}$ for each. Argue in two sentences why the three ratios should not
   be equal.
2. **Origin classification.** Classify each of the following as `official`, `own-model` or
   `forecast`, and write the one-line label the page displays: EGMS Ortho vertical velocity;
   your solar-farm search; CAMS dust optical depth for tomorrow; the floodfusion live map; a
   LiCSAR interferogram.
3. **The requirement you cannot verify.** Find the requirement of §5 that is hardest to verify
   automatically, and write the procedure that verifies it.
4. **The service gap.** In one paragraph, state what the observatory provides that Copernicus
   services do not, without claiming anything an operational service would dispute.
5. **The interview question.** In under two minutes, out loud, without notes: _"Why should Φ-lab
   care about a web viewer?"_ Your answer must contain the Arena, the trust panel and the
   served-versus-evaluated gap.

---

## 9. Where to look things up

- **Copernicus Land Monitoring Service, EGMS product pages** — look up the current product
  levels and release dates, before the dossier labels a velocity as vertical.
- **Copernicus Atmosphere Monitoring Service documentation** — look up the forecast issue
  times and the assimilation description, which decide the wording of the `forecast` label.
- **ESA Climate Change Initiative Open Data Portal** — look up which essential climate
  variables are available at a resolution useful on a globe, before choosing official climate
  layers.
- **Destination Earth programme pages** — look up its current scope and access model, before
  you mention it in an interview as context.
- **ESA Φ-lab news on Major TOM embeddings** — look up the embedding families and partners, so
  that your attribution is exact.

---

**Next**: [`01_earth_embeddings_what_the_vectors_measure.md`](01_earth_embeddings_what_the_vectors_measure.md)
