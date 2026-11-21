r"""Retrieval, habitat and change metrics (doc 06 §3-6, doc 02 §6).

Every retrieval score is measured away from its own neighbours: candidates within the exclusion radius
:math:`r_{ex} = L` of the query are removed **before** the ranking is truncated to :math:`k` (doc 10 C1).
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

# Label convention on the store grid (doc 05 §6): 1 positive (f >= 0.5), 0 negative (f = 0), -1 excluded.
POSITIVE, NEGATIVE, EXCLUDED = 1, 0, -1


# ---------------------------------------------------------------------------------- closed forms


def same_object_neighbours(object_area_m2: float, cell_m: float) -> float:
    r"""Cells of the same object that are not the query: :math:`A/s^2 - 1` (doc 06 §4)."""
    return max(object_area_m2 / cell_m**2 - 1.0, 0.0)


def corrected_precision(p_obs: float, q: float) -> float:
    r"""Precision corrected for positives missing from OSM: :math:`P_{obs} + (1 - P_{obs})q` (doc 06 §3)."""
    if not (0.0 <= p_obs <= 1.0 and 0.0 <= q <= 1.0):
        raise ValueError("precision and audited fraction must lie in [0, 1]")
    return p_obs + (1.0 - p_obs) * q


def auc_max(occupied_fraction: float) -> float:
    r"""Maximum presence-background AUC when the species occupies a fraction :math:`a`: :math:`1 - a/2`."""
    if not 0.0 <= occupied_fraction <= 1.0:
        raise ValueError("occupied fraction must lie in [0, 1]")
    return 1.0 - occupied_fraction / 2.0


# ---------------------------------------------------------------------------------- retrieval


@dataclass(frozen=True)
class RankedQuery:
    """One query's filtered ranking: labels of the top ``k`` and of every remaining candidate, in rank order."""

    precision_at_k: float
    average_precision: float
    n_positive_candidates: int


def ranked_average_precision(labels_in_rank_order: np.ndarray, n_positives: int) -> float:
    """Non-interpolated AP: the mean of precision at the rank of each positive, over all positives."""
    if n_positives <= 0:
        return float("nan")
    labels = np.asarray(labels_in_rank_order) == POSITIVE
    hits = np.cumsum(labels)
    ranks = np.arange(1, labels.size + 1)
    return float(np.sum((hits / ranks)[labels]) / n_positives)


def evaluate_query(
    similarities: np.ndarray,
    labels: np.ndarray,
    coords: np.ndarray,
    query_index: int,
    *,
    k: int,
    exclusion_radius_m: float | None,
) -> RankedQuery:
    """Precision at ``k`` and AP for one query over a candidate set.

    ``labels`` follows the POSITIVE / NEGATIVE / EXCLUDED convention; excluded cells are removed from the
    ranking, and so are the query itself and, unless ``exclusion_radius_m`` is ``None`` (row 11, the
    leakage row), every candidate within the radius of the query.
    """
    similarities = np.asarray(similarities, dtype=np.float64)
    labels = np.asarray(labels)
    keep = labels != EXCLUDED
    keep[query_index] = False
    if exclusion_radius_m is not None:
        dist2 = np.sum((coords - coords[query_index]) ** 2, axis=1)
        keep &= dist2 > exclusion_radius_m**2
    keep &= np.isfinite(similarities)
    cand_sim, cand_lab = similarities[keep], labels[keep]
    order = np.argsort(-cand_sim, kind="stable")
    ranked = cand_lab[order]
    n_pos = int(np.sum(ranked == POSITIVE))
    top = ranked[:k]
    p_at_k = float(np.mean(top == POSITIVE)) if top.size else float("nan")
    # No positive candidate at all (e.g. a class that does not survive aggregation to the served level):
    # nothing relevant can be retrieved, so AP is 0 rather than undefined — that is what the visitor gets.
    ap = ranked_average_precision(ranked, n_pos) if n_pos else 0.0
    return RankedQuery(p_at_k, ap, n_pos)


# ---------------------------------------------------------------------------------- habitat

#: Fixed suitability bins on the rank scale [0, 1]; histograms per block make the bootstrap cheap.
N_SUITABILITY_BINS = 200


def suitability_histograms(rank_scores: np.ndarray) -> np.ndarray:
    """Counts of rank-scale suitabilities in :data:`N_SUITABILITY_BINS` equal bins on [0, 1]."""
    clipped = np.clip(np.asarray(rank_scores, dtype=np.float64), 0.0, 1.0 - 1e-12)
    return np.bincount((clipped * N_SUITABILITY_BINS).astype(np.int64), minlength=N_SUITABILITY_BINS)


def boyce_from_histograms(presence_hist: np.ndarray, area_hist: np.ndarray, window: float = 0.1,
                          n_steps: int = 101) -> float:
    r"""Continuous Boyce index (Hirzel et al. 2006) from presence and area histograms on the rank scale.

    A moving window of width ``window`` slides over [0, 1]; in each position :math:`P/E` is the fraction of
    held-out presences over the fraction of area. The index is the Spearman correlation between window
    position and :math:`P/E`, over windows that contain area.
    """
    presence_hist = np.asarray(presence_hist, dtype=np.float64)
    area_hist = np.asarray(area_hist, dtype=np.float64)
    if presence_hist.sum() == 0 or area_hist.sum() == 0:
        return float("nan")
    p_frac = presence_hist / presence_hist.sum()
    e_frac = area_hist / area_hist.sum()
    edges = np.linspace(0.0, 1.0, N_SUITABILITY_BINS + 1)
    centres = 0.5 * (edges[:-1] + edges[1:])
    starts = np.linspace(0.0, 1.0 - window, n_steps)
    p_cum = np.concatenate([[0.0], np.cumsum(p_frac)])
    e_cum = np.concatenate([[0.0], np.cumsum(e_frac)])
    lo = np.searchsorted(centres, starts, side="left")
    hi = np.searchsorted(centres, starts + window, side="right")
    p_win, e_win = p_cum[hi] - p_cum[lo], e_cum[hi] - e_cum[lo]
    ok = e_win > 0
    if ok.sum() < 3:
        return float("nan")
    ratio = p_win[ok] / e_win[ok]
    if np.allclose(ratio, ratio[0]):
        return float("nan")
    return spearman_increasing_x(ratio)


def _average_ranks(values: np.ndarray) -> np.ndarray:
    """Ranks 1..n with ties given their average rank (the convention of scipy.stats.rankdata)."""
    order = np.argsort(values, kind="stable")
    sorted_vals = values[order]
    _, first, counts = np.unique(sorted_vals, return_index=True, return_counts=True)
    avg = first + (counts + 1) / 2.0
    ranks = np.empty(values.size)
    ranks[order] = np.repeat(avg, counts)
    return ranks


def spearman_increasing_x(y: np.ndarray) -> float:
    """Spearman correlation between window position (strictly increasing, ranks 1..n) and ``y``.

    Exactly ``scipy.stats.spearmanr(range(n), y)``, without its per-call overhead: the bootstrap calls it
    tens of thousands of times.
    """
    y = np.asarray(y, dtype=np.float64)
    rx = np.arange(1, y.size + 1, dtype=np.float64)
    ry = _average_ranks(y)
    rx -= rx.mean()
    ry -= ry.mean()
    denom = np.sqrt((rx @ rx) * (ry @ ry))
    return float(rx @ ry / denom) if denom > 0 else float("nan")


def auc_from_histograms(presence_hist: np.ndarray, background_hist: np.ndarray) -> float:
    """Presence-background AUC (Mann-Whitney) from histograms on a common bin scale; ties count half."""
    p = np.asarray(presence_hist, dtype=np.float64)
    b = np.asarray(background_hist, dtype=np.float64)
    if p.sum() == 0 or b.sum() == 0:
        return float("nan")
    b_below = np.concatenate([[0.0], np.cumsum(b)[:-1]])
    return float(np.sum(p * (b_below + 0.5 * b)) / (p.sum() * b.sum()))


def rank_scale(scores: np.ndarray, reference: np.ndarray) -> np.ndarray:
    """Map scores to [0, 1] as their quantile among ``reference`` (all cells of the region for one model)."""
    reference = np.sort(np.asarray(reference, dtype=np.float64))
    return np.searchsorted(reference, scores, side="right") / reference.size


# ---------------------------------------------------------------------------------- change


def average_precision_scores(scores: np.ndarray, labels: np.ndarray) -> float:
    """AP for a binary score (label 1 positive, 0 negative), ranking by descending score."""
    scores = np.asarray(scores, dtype=np.float64)
    labels = np.asarray(labels)
    n_pos = int(np.sum(labels == POSITIVE))
    if n_pos == 0:
        return float("nan")
    order = np.argsort(-scores, kind="stable")
    return ranked_average_precision(labels[order], n_pos)


def false_alarm_rate(stable_scores: np.ndarray, threshold: float) -> float:
    """Fraction of stable cells whose change score exceeds the threshold."""
    stable_scores = np.asarray(stable_scores, dtype=np.float64)
    if stable_scores.size == 0:
        return float("nan")
    return float(np.mean(stable_scores > threshold))
