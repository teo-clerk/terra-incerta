# 08.07 — Search Indices, Habitat Heads and Change Scoring: Three Estimators on One Store

> **Track**: Project 08 · **Est. time**: 6 h · **Difficulty**: 4 · **Milestone**: `P8-M4`
>
> **Prerequisites**: [`06_baselines_metrics_and_the_evaluation_protocol.md`](06_baselines_metrics_and_the_evaluation_protocol.md);
> `00_FOUNDATIONS/09_rtx4060_vram_playbook.md`, where the analytic memory ledger is **assumed**
> and not re-derived.
> **Learning objectives** — after this you can:
>
> 1. Compute the cost of an exact search over the store, and state when an approximate index is
>    justified and how its recall is measured.
> 2. Derive why a mean-of-seeds prototype fails for a class with several modes, and specify the
>    text-to-AlphaEarth bridge that avoids it.
> 3. Map a raw similarity to a calibrated score and to an abstention decision.
> 4. Specify the habitat head and the null-calibrated change score.
> 5. Write the inference memory ledger for an encoder and show that VRAM is not the binding
>    constraint.
>
> **Deliverable**: the search, habitat and change components and the VRAM ledger of `P8-M4`.

---

## 1. The claim, and why it is not enough

"Use a vector database" is the usual answer to search over embeddings. It hides the choice that
matters — whether an approximate index's lost recall is acceptable — and it says nothing about
the two other estimators on the same store. This document specifies all three.

## 2. Exact versus approximate search

An exact inner-product scan over the 100 m store costs, per query,

$$N d = 3.02\times10^{7} \times 64 = 1.93\times10^{9}\ \text{multiply-adds},$$

and holds $1.93$ GB resident. At a sustained int8 rate of $10^{10}$ multiply-adds per second
`(estimate to be replaced by a measurement on the serving machine)`, that is

$$\frac{1.93\times10^{9}}{10^{10}\ \mathrm{s^{-1}}} = 0.19\ \mathrm{s}.$$

**If the measured exact scan meets the latency budget of doc 08 §6, use it.** It has no recall
loss and nothing to tune. An approximate index (inverted lists with product quantisation) is
justified only when it does not, and then its recall at 100 against the exact scan is measured
on the Arena queries and reported (`P8-M4.1`). A faster index that loses 15 % of the true top
100 changes every Arena row it serves.

## 3. The text path and the bridge

Only the SigLIP family has a text encoder. A text query $t$ is embedded by it and searched in the
Major TOM space directly (row 2). AlphaEarth has no public text encoder, so the **bridge**
reaches it in two steps: take the top $K$ Major TOM cells for $t$, average AlphaEarth over each
cell's footprint to obtain seeds $\mathbf{s}_1,\dots,\mathbf{s}_K$, and search AlphaEarth with
them (row 12).

How the seeds are combined decides the result. The **prototype** $\mathbf{p} = \sum_k
\mathbf{s}_k / \|\sum_k \mathbf{s}_k\|$ is the obvious choice and fails for a class with modes.
If half the seeds are Tuscan vineyards $\mathbf{a}$ and half Sicilian vineyards $\mathbf{b}$ with
$\mathbf{a}\cdot\mathbf{b} = c$, then

$$\cos(\mathbf{p}, \mathbf{a}) = \frac{(1 + c)/2}{\sqrt{(1 + c)/2}} = \sqrt{\frac{1 + c}{2}} .$$

With $c = 0$ the prototype is at $\sqrt{0.5} = 0.71$ from each mode and equally far from both:
it retrieves cells that resemble an average of the two, which may be neither. **Max-over-seeds**
scoring — rank each candidate by $\max_k \cos(\mathbf{x}, \mathbf{s}_k)$ — retrieves both modes.
Implement both and let the Arena choose; record the choice in the protocol.

## 4. Calibrated scores and abstention

For each index, sample $10^{5}$ random query–candidate pairs and store the quantiles of their
similarity: the measured null of doc 01 §3. A result's **calibrated score** is the quantile of
its similarity in that null. The Arena then gives, per class, precision as a function of the
calibrated score; the **abstention threshold** is the calibrated score at which precision first
exceeds $p^{*} = 1 - 1/\kappa$ (doc 00 §6). Below it, the search returns "no confident match"
rather than a list. A raw cosine never appears in the user interface.

## 5. The habitat head

L2-regularised logistic regression of presences against background on the 64-dimensional
embedding, with background drawn uniformly in EPSG:3035 (row 13) or from the target group
(row 14), $M \ge 10^{4}$, presences and background weighted to equal total weight. The
regularisation strength is chosen by inner cross-validation over training blocks only. Fit with
three background-sampling seeds and report the spread. The output is a relative suitability,
mapped to a rank for display (doc 02 §3).

## 6. The change score

For each cell, with embeddings $\mathbf{e}_{1}$ and $\mathbf{e}_{2}$ from the two years,

$$\boxed{\;s = 1 - \cos(\mathbf{e}_{1}, \mathbf{e}_{2})\;}.$$

Its distribution on stable cells (doc 06 §6) is the null. Choose the threshold $s^{*}$ as the
$(1-\alpha)$ quantile of that null, so that a fraction $\alpha$ of stable cells are flagged; with
$\alpha = 0.01$, one stable cell in a hundred is a false alarm by construction, and the Arena
measures how many burnt cells exceed $s^{*}$.

**Change by example** is exploratory and stays out of the Arena's core rows: use the difference
$\boldsymbol\delta = \mathbf{e}_{2} - \mathbf{e}_{1}$ as a change descriptor and search for cells
with similar $\boldsymbol\delta$. It works only where a kind of change moves embeddings in a
consistent direction; measure that on burnt cells before showing it to anyone.

## 7. Latency

Measure the 95th-percentile latency of every search mode and of the dossier over 200 requests
after 20 warm-up requests, on the serving machine, warm. Cache the null quantiles, the seeds of
frequent text queries and the dossier entries of the most-clicked cells. Record the cache hit
rate during the load test; a latency figure measured with a full cache is a different claim
from one measured cold.

## 8. The inference memory ledger

For extraction under `torch.inference_mode()` with bf16 weights, no gradients and no optimizer
state are held, and activations are not retained across layers. The peak is approximately

$$M_{\mathrm{peak}} \approx M_{\mathrm{ctx}} + 2P + B\,\max_{\ell} a_{\ell},$$

with $M_{\mathrm{ctx}}$ the CUDA context and workspaces, $P$ the parameter count at two bytes
each, $B$ the batch and $a_\ell$ the per-sample working set of layer $\ell$ in bytes.

**Illustration for a ViT-B/16-sized encoder at 224 pixels** — an illustration, not TerraMind's
figures, which you look up. $P = 8.6\times10^{7}$ gives $2P = 172$ MB. With $T = 197$ tokens and
width 768, the widest per-sample tensor is the MLP hidden state, $197 \times 3072 \times 2\ \mathrm{B}
= 1.21$ MB; with input and output streams and SDPA not materialising the attention matrix,
take $a_\ell \approx 2.5$ MB as a generous bound. Take $M_{\mathrm{ctx}}$ at the top of the
range of `00_FOUNDATIONS/09` §1 — 350 MiB of context plus 400 MiB of workspaces, about
0.75 GB. At $B = 256$:

$$M_{\mathrm{peak}} \approx 0.75\ \mathrm{GB} + 0.17\ \mathrm{GB} + 256 \times 2.5\ \mathrm{MB}
= 0.75 + 0.17 + 0.64 = 1.56\ \mathrm{GB},$$

against 6.8 GiB of plannable tensor memory.

**VRAM is not the constraint for extraction; reading tiles from disk is.** Write the ledger for
the real encoder with `tools/vram/memory_estimator.py` before the first run, measure
`torch.cuda.max_memory_allocated()`, and record both (`P8-M4.5`). Then measure tiles per second
and compare with the disk read rate: whichever is lower sets the extraction wall clock.

---

## 9. Exercises

1. **Exact, measured.** Measure the exact-scan p95 latency on your serving machine and replace
   the estimate of §2. Decide whether an approximate index is needed.
2. **Prototype versus max.** Run the bridge with both seed combinations for "vineyard" and
   "greenhouse". Report precision at 100 per region and explain any difference from §3.
3. **Your threshold.** From the Arena reliability curve for one class, find the calibrated score
   at which precision exceeds $p^{*}$, and the fraction of queries that would abstain.
4. **Your ledger.** Write the inference ledger for TerraMind from its published configuration
   and compare with the measured peak.
5. **The interview question.** In under two minutes, out loud, without notes: _"Your search uses
   an approximate index. What did that cost you?"_ Your answer must contain recall at 100
   against exact search and its effect on the Arena.

---

## 10. Where to look things up

- **Jégou, Douze and Schmid (2011), "Product quantization for nearest neighbor search"** — look
  up the recall–memory trade-off, before choosing an approximate index.
- **The FAISS documentation and wiki** — look up index types and the measured recall procedure.
- **The SigLIP paper (Zhai et al., 2023)** — look up how the text and image towers are aligned,
  which bounds what row 2 can achieve.
- **TerraMind model card** — look up the parameter count, input resolution and token layout for
  the ledger of §8.

---

**Next**: [`08_globe_application_architecture.md`](08_globe_application_architecture.md)
