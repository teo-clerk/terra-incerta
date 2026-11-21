"""The three Arena tasks, each returning per-block payloads for the block bootstrap.

Retrieval payloads are ratio records ``(class, numerator, denominator)``: for example queries the numerator
is the query's score and the denominator 1, so a class's value is the mean over its queries; for text and
bridge queries, which have no location, each fold's top-k results are attributed to the blocks they fall
in (hits, results), so a class's value is the pooled precision of what was retrieved. The metric is the
macro average over classes of Σnumerator / Σdenominator over the resampled blocks.
"""

from __future__ import annotations

import time
from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass, field

import numpy as np
from scipy.stats import spearmanr

from eoatlas.change.score import change_score, null_threshold
from eoatlas.config import ArenaRow
from eoatlas.evaluation.data import ArenaData, Level, pca_int8, standardise_for_cosine
from eoatlas.evaluation.metrics import (
    N_SUITABILITY_BINS,
    auc_from_histograms,
    average_precision_scores,
    boyce_from_histograms,
    evaluate_query,
    false_alarm_rate,
    rank_scale,
    ranked_average_precision,
    suitability_histograms,
)
from eoatlas.habitat.model import choose_l2, fit_logistic, target_group_background, uniform_background
from eoatlas.search.index import ExactIndex, max_over_seeds, prototype_query
from eoatlas.store.split import BlockSplit

RatioRecord = tuple[str, float, float]


@dataclass
class TaskResult:
    payloads: dict[str, dict[int, object]] = field(default_factory=dict)  # metric -> block -> payload
    extras: dict[str, object] = field(default_factory=dict)


# ---------------------------------------------------------------------------------- shared helpers


def macro_ratio(payloads: Sequence[list[RatioRecord]]) -> float:
    num: dict[str, float] = defaultdict(float)
    den: dict[str, float] = defaultdict(float)
    for records in payloads:
        for cls, n, d in records:
            num[cls] += n
            den[cls] += d
    values = [num[c] / den[c] for c in den if den[c] > 0]
    return float(np.mean(values)) if values else float("nan")


def representation(data: ArenaData, row: ArenaRow, year: int) -> np.ndarray:
    """The vectors a row searches, fits and differences: its family, level and serving compression."""
    level: Level = row.level
    if row.family == "floor":
        return standardise_for_cosine(data.floor_features(year, level))
    vectors = data.embeddings(row.family, year, level)
    if row.compress == "int8_pca16":
        return pca_int8(vectors, 16, seed=row.evaluation.seed)
    return vectors


def cell_blocks(data: ArenaData, split: BlockSplit, level: Level) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Centres, block ids and folds of every cell at a level."""
    centres = data.grid(level).all_centres()
    return centres, split.block_id(centres[:, 0], centres[:, 1]), split.fold_of(centres[:, 0], centres[:, 1])


def query_cells(data: ArenaData, n_per_class: int, seed: int) -> dict[str, np.ndarray]:
    """Fixed native query locations per class, shared by every row so that rows can be paired."""
    rng = np.random.default_rng(seed)
    out = {}
    for cls in data.class_names():
        positives = np.flatnonzero(data.labels(cls, "native") == 1)
        out[cls] = rng.choice(positives, size=min(n_per_class, positives.size), replace=False)
    return out


# ---------------------------------------------------------------------------------- retrieval


def run_retrieval(data: ArenaData, row: ArenaRow, split: BlockSplit, radius_m: float) -> TaskResult:
    cfg = row.retrieval
    level: Level = row.level
    vectors = representation(data, row, 1)
    centres, blocks, folds = cell_blocks(data, split, level)
    _, native_blocks, _ = cell_blocks(data, split, "native")
    index = ExactIndex(vectors, centres, null_seed=row.evaluation.seed)
    result = TaskResult(payloads={"p_at_k": defaultdict(list), "ap": defaultdict(list)})
    per_class: dict[str, dict[str, list[float]]] = defaultdict(lambda: {"p": [], "ap": []})
    reliability: list[tuple[float, int]] = []

    if cfg.query == "example":
        radius = radius_m if cfg.exclusion else None
        for cls, natives in query_cells(data, cfg.queries_per_class, row.evaluation.seed).items():
            labels = data.labels(cls, level)
            q_cells = natives if level == "native" else data.native_to_served(natives)
            for start in range(0, q_cells.size, 32):
                chunk = q_cells[start:start + 32]
                sims = index.similarities(index.dense(chunk))
                for j, cell in enumerate(chunk):
                    rq = evaluate_query(sims[j], labels, centres, int(cell), k=cfg.k, exclusion_radius_m=radius)
                    block = int(native_blocks[natives[start + j]])
                    result.payloads["p_at_k"][block].append((cls, rq.precision_at_k, 1.0))
                    result.payloads["ap"][block].append((cls, rq.average_precision, 1.0))
                    per_class[cls]["p"].append(rq.precision_at_k)
                    per_class[cls]["ap"].append(rq.average_precision)
                    reliability.extend(_reliability_pairs(index, sims[j], labels, centres, int(cell), cfg.k, radius))
    else:
        _ranked_by_fold(data, row, index, vectors, centres, blocks, folds, radius_m, result, per_class)

    result.extras["per_class"] = {c: {"p_at_k": float(np.nanmean(v["p"])), "ap": float(np.nanmean(v["ap"])),
                                      "n": len(v["p"])} for c, v in per_class.items()}
    result.extras["reliability"] = _reliability_curve(reliability)
    result.extras["storage_bytes"] = int(index.nbytes)
    result.extras["p95_ms"] = _latency_p95(index, row, radius_m)
    result.extras["null_p9999"] = index.null_quantile(0.9999)
    return result


def _ranked_by_fold(data, row, index, vectors, centres, blocks, folds, radius_m, result, per_class) -> None:
    """Text and bridge queries: rank each fold's cells; the bridge seeds come from the other folds."""
    cfg = row.retrieval
    level: Level = row.level
    siglip = data.embeddings("siglip", 1, level) if cfg.query == "bridge" else None
    siglip_index = ExactIndex(siglip, centres) if siglip is not None else None
    for cls in data.class_names():
        labels = data.labels(cls, level)
        text = data.text_query(cls)
        for fold in sorted(set(folds.tolist()) - {-1}):
            in_fold = folds == fold
            if cfg.query == "text":
                scores = index.similarities(text)[0].astype(np.float64)
            else:
                text_sims = siglip_index.similarities(text)[0].astype(np.float64)
                text_sims[in_fold] = np.nan  # seeds never come from the fold being scored
                seeds_idx = np.argsort(-np.nan_to_num(text_sims, nan=-np.inf))[: cfg.bridge_seeds]
                seeds = vectors[seeds_idx]
                if cfg.bridge_combine == "max":
                    scores = max_over_seeds(index, seeds).astype(np.float64)
                else:
                    scores = index.similarities(prototype_query(seeds))[0].astype(np.float64)
                d2 = ((centres[:, None, :] - centres[seeds_idx][None, :, :]) ** 2).sum(-1).min(axis=1)
                scores[d2 <= radius_m**2] = np.nan
            keep = in_fold & (labels != -1) & np.isfinite(scores)
            cand = np.flatnonzero(keep)
            order = cand[np.argsort(-scores[cand], kind="stable")]
            top = order[: cfg.k]
            n_pos = int(np.sum(labels[order] == 1))
            if n_pos == 0:  # nothing of this class in the fold: there is nothing to find, so no score
                continue
            ap = ranked_average_precision(labels[order], n_pos)
            fold_blocks = np.unique(blocks[in_fold])
            hits = defaultdict(float)
            count = defaultdict(float)
            for cell in top:
                hits[int(blocks[cell])] += float(labels[cell] == 1)
                count[int(blocks[cell])] += 1.0
            for b in fold_blocks:
                b = int(b)
                if count[b]:
                    result.payloads["p_at_k"][b].append((cls, hits[b], count[b]))
                result.payloads["ap"][b].append((cls, ap / fold_blocks.size, 1.0 / fold_blocks.size))
            per_class[cls]["p"].append(float(np.mean(labels[top] == 1)) if top.size else float("nan"))
            per_class[cls]["ap"].append(ap)


def _reliability_pairs(index, sims, labels, centres, cell, k, radius) -> list[tuple[float, int]]:
    s = sims.astype(np.float64).copy()
    s[labels == -1] = np.nan
    s[cell] = np.nan
    if radius is not None:
        s[np.sum((centres - centres[cell]) ** 2, axis=1) <= radius**2] = np.nan
    s = np.where(np.isfinite(s), s, -np.inf)
    top = np.argpartition(-s, k)[:k]
    return list(zip(index.calibrate(s[top]).tolist(), (labels[top] == 1).astype(int).tolist()))


def _reliability_curve(pairs: list[tuple[float, int]]) -> dict[str, list[float]]:
    """Precision of results whose calibrated score is at least each edge (doc 07 §4)."""
    if not pairs:
        return {"scores": [], "precision": [], "n": []}
    arr = np.asarray(pairs, dtype=np.float64)
    edges = [0.0, 0.9, 0.99, 0.995, 0.999, 0.9995, 0.9999]
    prec, n = [], []
    for e in edges:
        sel = arr[:, 0] >= e
        n.append(int(sel.sum()))
        prec.append(float(arr[sel, 1].mean()) if sel.any() else float("nan"))
    return {"scores": edges, "precision": prec, "n": n}


def _latency_p95(index: ExactIndex, row: ArenaRow, radius_m: float) -> float:
    ev = row.evaluation
    rng = np.random.default_rng(ev.seed)
    cells = rng.choice(np.flatnonzero(index.valid), size=ev.latency_queries + ev.latency_warmup)
    times = []
    for i, cell in enumerate(cells):
        t0 = time.perf_counter()
        index.search(index.dense(np.array([cell]))[0], row.retrieval.k, exclude_within_m=radius_m,
                     query_xy=index.coords[cell])
        if i >= ev.latency_warmup:
            times.append(1000.0 * (time.perf_counter() - t0))
    return float(np.percentile(times, 95))


# ---------------------------------------------------------------------------------- habitat


def boyce_metric(payloads: Sequence[dict[str, list[tuple[np.ndarray, np.ndarray]]]]) -> float:
    """Median over species of the seed-mean continuous Boyce index on the pooled block histograms."""
    return _habitat_metric(payloads, boyce_from_histograms)


def auc_metric(payloads: Sequence[dict[str, list[tuple[np.ndarray, np.ndarray]]]]) -> float:
    return _habitat_metric(payloads, auc_from_histograms)


def _habitat_metric(payloads, fn) -> float:
    if not payloads:
        return float("nan")
    per_species = []
    for sp in payloads[0]:
        n_seeds = len(payloads[0][sp])
        seed_values = []
        for s in range(n_seeds):
            pres = sum(p[sp][s][0] for p in payloads)
            area = sum(p[sp][s][1] for p in payloads)
            seed_values.append(fn(pres, area))
        per_species.append(np.nanmean(seed_values) if np.isfinite(seed_values).any() else np.nan)
    finite = [v for v in per_species if np.isfinite(v)]
    return float(np.median(finite)) if finite else float("nan")


def run_habitat(data: ArenaData, row: ArenaRow, split: BlockSplit) -> TaskResult:
    cfg = row.habitat
    level: Level = row.level
    features = (data.env_covariates(level) if row.family == "floor" else representation(data, row, 1)).astype(np.float64)
    if features.dtype == np.int8:  # pragma: no cover - representation() already dequantises via float cast
        features = features.astype(np.float64)
    _, blocks, block_folds = cell_blocks(data, split, level)
    valid = np.all(np.isfinite(features), axis=1) & (block_folds >= 0)
    if cfg.split == "random":
        folds = np.random.default_rng(row.evaluation.seed).integers(0, split.n_folds, size=blocks.size)
    else:
        folds = block_folds
    fold_ids = sorted(set(folds[valid].tolist()))
    valid_cells = np.flatnonzero(valid)
    unique_blocks = np.unique(blocks[valid])
    payload: dict[int, dict[str, list]] = {int(b): {} for b in unique_blocks}
    per_species: dict[str, dict[str, float]] = {}
    for sp in data.species():
        presences = data.presence_cells(sp, level)
        presences = presences[valid[presences]]
        group = data.group_record_cells(sp, level)
        group = group[valid[group]]
        train0 = folds != fold_ids[0]
        l2 = choose_l2(features, presences[train0[presences]],
                       _background(cfg, valid_cells[train0[valid_cells]], group[train0[group]], 5000, 0),
                       np.where(train0, folds, -1), grid=(0.1, 1.0, 10.0))
        for b in payload:
            payload[b][sp] = []
        cross_fitted = np.full(features.shape[0], np.nan)
        for seed in cfg.seeds:
            pres_hist = {int(b): np.zeros(N_SUITABILITY_BINS) for b in unique_blocks}
            area_hist = {int(b): np.zeros(N_SUITABILITY_BINS) for b in unique_blocks}
            for f in fold_ids:
                train = folds != f
                bg = _background(cfg, valid_cells[train[valid_cells]], group[train[group]], cfg.n_background, seed)
                head = fit_logistic(features[presences[train[presences]]], features[bg], l2)
                decision = head.decision(features[valid_cells])
                ranks = np.full(features.shape[0], np.nan)
                ranks[valid_cells] = rank_scale(decision, decision)
                test_cells = valid_cells[folds[valid_cells] == f]
                test_pres = presences[folds[presences] == f]
                if seed == cfg.seeds[0]:
                    cross_fitted[test_cells] = ranks[test_cells]
                for b in np.unique(blocks[test_cells]):
                    b = int(b)
                    in_b = test_cells[blocks[test_cells] == b]
                    pres_b = test_pres[blocks[test_pres] == b]
                    area_hist[b] += suitability_histograms(ranks[in_b])
                    if pres_b.size:
                        pres_hist[b] += suitability_histograms(ranks[pres_b])
            for b in payload:
                payload[b][sp].append((pres_hist[b], area_hist[b]))
        per_species[sp] = _species_summary(data, sp, level, payload, cross_fitted, valid, presences, l2)
    return TaskResult(payloads={"boyce": payload, "auc": payload}, extras={"per_species": per_species})


def _background(cfg, valid_train: np.ndarray, group_train: np.ndarray, m: int, seed: int) -> np.ndarray:
    if cfg.background == "uniform":
        return uniform_background(valid_train, m, seed)
    return target_group_background(group_train, m, seed)


def _species_summary(data, sp, level, payload, cross_fitted, valid, presences, l2) -> dict[str, float]:
    blocks = list(payload.values())
    seeds = len(blocks[0][sp])
    boyce = np.nanmean([boyce_from_histograms(sum(p[sp][s][0] for p in blocks), sum(p[sp][s][1] for p in blocks))
                        for s in range(seeds)])
    auc = np.nanmean([auc_from_histograms(sum(p[sp][s][0] for p in blocks), sum(p[sp][s][1] for p in blocks))
                      for s in range(seeds)])
    summary = {"boyce": float(boyce), "auc": float(auc), "n_presence_cells": int(presences.size), "l2": float(l2)}
    truth = data.truth_intensity(sp, level)
    if truth is not None:  # synthetic only: does the map rank the animals, or the observers?
        ok = valid & np.isfinite(cross_fitted)
        summary["truth_spearman"] = float(spearmanr(cross_fitted[ok], truth[ok]).statistic)
    return summary


# ---------------------------------------------------------------------------------- change


def change_ap_metric(payloads: Sequence[tuple[np.ndarray, np.ndarray]]) -> float:
    if not payloads:
        return float("nan")
    scores = np.concatenate([p[0] for p in payloads])
    labels = np.concatenate([p[1] for p in payloads])
    return average_precision_scores(scores, labels)


def run_change(data: ArenaData, row: ArenaRow, split: BlockSplit) -> TaskResult:
    level: Level = row.level
    if row.family == "floor":  # |ΔNDVI| analogue of dNBR: the median-NDVI drop between the years
        ndvi_median = 13
        scores = (data.floor_features(1, level)[:, ndvi_median] - data.floor_features(2, level)[:, ndvi_median]).astype(np.float64)
    else:
        e1, e2 = representation(data, row, 1), representation(data, row, 2)
        if e1.dtype == np.int8:
            from eoatlas.embeddings import dequantise_int8, l2_normalise
            e1, e2 = l2_normalise(dequantise_int8(e1)), l2_normalise(dequantise_int8(e2))
        scores = change_score(e1, e2)
    labels = data.change_labels(level)
    _, blocks, folds = cell_blocks(data, split, level)
    use = (labels >= 0) & np.isfinite(scores) & (folds >= 0)
    payload: dict[int, tuple[np.ndarray, np.ndarray]] = {}
    for b in np.unique(blocks[use]):
        sel = use & (blocks == b)
        payload[int(b)] = (scores[sel], labels[sel].astype(np.int64))
    far = []
    for f in sorted(set(folds[use].tolist())):
        train_stable = scores[use & (folds != f) & (labels == 0)]
        test_stable = scores[use & (folds == f) & (labels == 0)]
        if train_stable.size and test_stable.size:
            far.append(false_alarm_rate(test_stable, null_threshold(train_stable, row.change.alpha)))
    extras = {"false_alarm_rate": float(np.mean(far)) if far else float("nan"),
              "n_burnt": int(np.sum(labels[use] == 1)), "n_stable": int(np.sum(labels[use] == 0))}
    return TaskResult(payloads={"change_ap": payload}, extras=extras)
