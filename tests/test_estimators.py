"""Search, habitat, change and the metrics, each checked against a planted answer."""

import numpy as np
import pytest

from eoatlas.abstention import ReliabilityCurve, abstention_fraction, should_show
from eoatlas.change.score import change_direction_consistency, change_score, null_threshold
from eoatlas.embeddings import (
    dequantise_int8,
    expected_null_max,
    l2_normalise,
    null_max_quantile,
    quantise_int8,
    random_pair_cosines,
)
from eoatlas.evaluation.bootstrap import BlockedSample, block_bootstrap, paired_block_bootstrap
from eoatlas.evaluation.metrics import (
    auc_from_histograms,
    average_precision_scores,
    boyce_from_histograms,
    evaluate_query,
    false_alarm_rate,
    rank_scale,
    ranked_average_precision,
    suitability_histograms,
)
from eoatlas.habitat.model import fit_logistic, target_group_background, uniform_background
from eoatlas.search.index import ExactIndex, max_over_seeds, prototype_query, recall_at_k

# ------------------------------------------------------------------ embeddings and search


def test_random_unit_vectors_have_null_sd_one_over_root_d():
    """Measured random-pair cosines at d = 64 have mean 0 and sd 0.125 (doc 01 §3)."""
    x = l2_normalise(np.random.default_rng(0).standard_normal((20_000, 64)))
    cos = random_pair_cosines(x, 50_000, seed=1)
    assert abs(cos.mean()) < 0.005
    assert cos.std() == pytest.approx(0.125, rel=0.03)


def test_noise_top1_matches_the_exact_null_maximum():
    """Pure noise reaches the exact Beta-law maximum; σ0√(2 ln N) overstates it (doc 01 §4, erratum E2)."""
    rng = np.random.default_rng(2)
    n = 50_000
    x = l2_normalise(rng.standard_normal((n, 64))).astype(np.float32)
    q = l2_normalise(rng.standard_normal((100, 64))).astype(np.float32)
    top1 = (q @ x.T).max(axis=1)
    assert np.median(top1) == pytest.approx(null_max_quantile(n, 64), abs=0.01)
    assert expected_null_max(n, 64) - np.median(top1) > 0.05
    assert null_max_quantile(30_200_000, 64) == pytest.approx(0.616, abs=0.002)


def test_int8_round_trip_error_is_tiny():
    """int8 storage changes cosines by ~0.002, far below the null spread (doc 01 §7)."""
    rng = np.random.default_rng(3)
    x = l2_normalise(rng.standard_normal((2000, 64)))
    q = l2_normalise(rng.standard_normal(64))
    err = dequantise_int8(quantise_int8(x)) @ q - x @ q
    assert np.std(err) == pytest.approx(0.00226, rel=0.15)
    with pytest.raises(ValueError):
        quantise_int8(np.array([2.0]))


def _index_with_planted_class(n=4000, seed=0):
    rng = np.random.default_rng(seed)
    x = l2_normalise(rng.standard_normal((n, 32)))
    target = l2_normalise(rng.standard_normal(32))
    x[:50] = l2_normalise(target + 0.2 * rng.standard_normal((50, 32)) / np.sqrt(32))
    coords = rng.uniform(0, 100_000, size=(n, 2))
    return ExactIndex(x, coords, null_seed=1), target


def test_exact_index_finds_planted_cells_with_high_calibrated_scores():
    """The planted class is retrieved first and its calibrated scores sit at the top of the null."""
    index, target = _index_with_planted_class()
    result = index.search(target, 50)
    assert set(result.indices.tolist()) == set(range(50))
    assert result.calibrated.min() > 0.999
    assert index.calibrate(np.array([-1.0]))[0] == 0.0


def test_exclusion_radius_removes_neighbours():
    """No result lies within the exclusion radius of the query location."""
    index, target = _index_with_planted_class()
    centre = index.coords[0]
    result = index.search(target, 30, exclude_within_m=20_000, query_xy=centre)
    d = np.linalg.norm(index.coords[result.indices] - centre, axis=1)
    assert (d > 20_000).all()
    with pytest.raises(ValueError):
        index.search(target, 5, exclude_within_m=1.0)


def test_int8_index_agrees_with_float_index():
    """Serving from int8 changes the top-50 by at most a couple of cells."""
    index, target = _index_with_planted_class()
    vectors = index.dense(np.arange(index.size))
    q_index = ExactIndex(quantise_int8(vectors), index.coords)
    assert q_index.nbytes == index.size * 32
    assert recall_at_k(index.search(target, 50).indices, q_index.search(target, 50).indices) >= 0.96


def test_max_over_seeds_keeps_both_modes_and_prototype_does_not():
    """Two orthogonal modes: max-over-seeds ranks both first; the prototype prefers neither (doc 07 §3)."""
    rng = np.random.default_rng(4)
    d = 32
    a, b = np.eye(d)[0], np.eye(d)[1]
    noise = lambda k: 0.15 * rng.standard_normal((k, d)) / np.sqrt(d)  # noqa: E731
    x = l2_normalise(rng.standard_normal((3000, d)))
    x[:40] = l2_normalise(a + noise(40))
    x[40:80] = l2_normalise(b + noise(40))
    x[80:120] = l2_normalise(a + b + noise(40))  # cells that look like an average of the two modes
    index = ExactIndex(x, rng.uniform(0, 1, (3000, 2)))
    seeds = np.vstack([a, b])
    by_max = np.argsort(-max_over_seeds(index, seeds))[:80]
    assert set(by_max.tolist()) == set(range(80))
    proto = index.similarities(prototype_query(seeds))[0]
    assert set(np.argsort(-proto)[:40].tolist()) == set(range(80, 120))


def test_recall_at_k():
    assert recall_at_k(np.array([1, 2, 3, 4]), np.array([4, 3, 9, 8])) == 0.5
    with pytest.raises(ValueError):
        recall_at_k(np.array([]), np.array([1]))


# ------------------------------------------------------------------ retrieval metrics


def test_exclusion_radius_turns_object_size_into_retrieval_skill():
    """A large object's own cells fill the top-k without the radius (row 11); with it, they are gone."""
    n = 1000
    coords = np.column_stack([np.arange(n) * 100.0, np.zeros(n)])
    labels = np.zeros(n, dtype=np.int8)
    labels[:150] = 1          # one big object: cells 0..149, contiguous
    labels[900:905] = 1       # five far-away positives
    sims = np.where(labels == 1, 0.9, 0.1) - np.arange(n) * 1e-5
    leaky = evaluate_query(sims, labels, coords, 0, k=100, exclusion_radius_m=None)
    honest = evaluate_query(sims, labels, coords, 0, k=100, exclusion_radius_m=20_000.0)
    assert leaky.precision_at_k == 1.0
    assert honest.precision_at_k == pytest.approx(0.05)
    assert honest.n_positive_candidates == 5


def test_excluded_labels_are_not_candidates():
    """Cells with 0 < f < 0.5 are neither positive nor negative: they leave the ranking (doc 05 §6)."""
    coords = np.zeros((4, 2))
    labels = np.array([1, -1, 1, 0], dtype=np.int8)
    sims = np.array([1.0, 0.99, 0.5, 0.4])
    rq = evaluate_query(sims, labels, coords, 0, k=2, exclusion_radius_m=None)
    assert rq.precision_at_k == 0.5


def test_ranked_average_precision():
    """AP of [1, 0, 1] with 2 positives is (1 + 2/3) / 2."""
    assert ranked_average_precision(np.array([1, 0, 1]), 2) == pytest.approx((1 + 2 / 3) / 2)
    assert np.isnan(ranked_average_precision(np.array([0]), 0))
    assert average_precision_scores(np.array([0.9, 0.5, 0.1]), np.array([1, 0, 1])) == pytest.approx((1 + 2 / 3) / 2)


# ------------------------------------------------------------------ habitat


def test_boyce_is_one_for_a_monotone_model_and_low_for_noise():
    """Presences concentrated at high suitability give Boyce ≈ 1; presences placed like area give ≈ noise."""
    rng = np.random.default_rng(5)
    area = rng.uniform(0, 1, 100_000)
    good = rng.choice(area, size=3000, p=area**3 / np.sum(area**3))
    assert boyce_from_histograms(suitability_histograms(good), suitability_histograms(area)) > 0.95
    random = rng.choice(area, size=3000)
    assert abs(boyce_from_histograms(suitability_histograms(random), suitability_histograms(area))) < 0.6
    assert np.isnan(boyce_from_histograms(np.zeros(200), suitability_histograms(area)))


def test_fast_spearman_equals_scipy_with_ties():
    """The bootstrap's Spearman equals scipy's, including tied values."""
    from scipy.stats import spearmanr

    from eoatlas.evaluation.metrics import spearman_increasing_x

    rng = np.random.default_rng(9)
    for y in (rng.normal(size=50), np.round(rng.normal(size=80), 1), np.array([0.0, 0.0, 1.0, 1.0, 3.0])):
        assert spearman_increasing_x(y) == pytest.approx(spearmanr(np.arange(y.size), y).statistic, abs=1e-12)


def test_auc_from_histograms():
    """Separated distributions give AUC 1; identical give 0.5."""
    hi = suitability_histograms(np.full(100, 0.9))
    lo = suitability_histograms(np.full(100, 0.1))
    assert auc_from_histograms(hi, lo) == 1.0
    assert auc_from_histograms(hi, hi) == 0.5


def test_rank_scale():
    assert np.allclose(rank_scale(np.array([0.0, 5.0, 10.0]), np.arange(10.0)), [0.1, 0.6, 1.0])


def _presence_only_world(n=40_000, seed=6):
    rng = np.random.default_rng(seed)
    z = rng.standard_normal((n, 3))
    lam = np.exp(1.2 * z[:, 0] - 0.8 * z[:, 1])
    effort = np.exp(1.5 * z[:, 2])            # observers prefer z2, which the species ignores
    return rng, z, lam, effort


def test_logistic_slopes_are_identified_and_intercept_is_not():
    """Background size moves the intercept by ≈ ln 10 and leaves the slopes alone (doc 02 §3, Ex. 1)."""
    rng, z, lam, _ = _presence_only_world()
    p = rng.choice(len(z), 2000, p=lam / lam.sum())
    bg_small = rng.choice(len(z), 10_000)
    bg_large = rng.choice(len(z), 100_000)
    unweighted = {}
    for name, bg in (("small", bg_small), ("large", bg_large)):
        x = np.vstack([z[p], z[bg]])
        y = np.r_[np.ones(len(p)), np.zeros(len(bg))]
        from scipy.optimize import minimize
        from scipy.special import log_expit

        def nll(t, x=x, y=y):
            eta = x @ t[:3] + t[3]
            return -np.sum(y * log_expit(eta) + (1 - y) * log_expit(-eta))

        unweighted[name] = minimize(nll, np.zeros(4), method="L-BFGS-B").x
    assert np.allclose(unweighted["small"][:3], unweighted["large"][:3], atol=0.12)
    assert unweighted["small"][3] - unweighted["large"][3] == pytest.approx(np.log(10), abs=0.15)
    head = fit_logistic(z[p], z[bg_small], l2=0.01)
    assert head.weights[0] > 0.5 and head.weights[1] < -0.3


def test_target_group_background_cancels_observer_effort():
    """Uniform background learns the observers' preference; target-group background removes it (doc 02 §4)."""
    rng, z, lam, effort = _presence_only_world()
    records = rng.choice(len(z), 3000, p=lam * effort / np.sum(lam * effort))
    group_lam = np.exp(0.3 * z[:, 0] + 0.3 * z[:, 1])
    group = rng.choice(len(z), 30_000, p=group_lam * effort / np.sum(group_lam * effort))
    uniform = fit_logistic(z[records], z[uniform_background(np.arange(len(z)), 10_000, 0)], l2=0.01)
    target = fit_logistic(z[records], z[target_group_background(group, 10_000, 0)], l2=0.01)
    assert uniform.weights[2] > 0.8           # effort absorbed into the 'habitat'
    assert abs(target.weights[2]) < 0.25      # effort cancelled
    with pytest.raises(ValueError):
        target_group_background(np.array([], dtype=int), 10, 0)


# ------------------------------------------------------------------ change


def test_change_score_and_null_threshold():
    """Stable cells exceed s* at the rate α by construction; burnt cells exceed it far more often."""
    rng = np.random.default_rng(7)
    e1 = l2_normalise(rng.standard_normal((5000, 16)))
    stable2 = l2_normalise(e1 + 0.05 * rng.standard_normal((5000, 16)))
    burn_dir = l2_normalise(rng.standard_normal(16))
    burnt2 = l2_normalise(e1[:500] + 0.8 * burn_dir)
    s_stable = change_score(e1, stable2)
    threshold = null_threshold(s_stable[:2500], alpha=0.01)
    assert false_alarm_rate(s_stable[2500:], threshold) == pytest.approx(0.01, abs=0.008)
    assert np.mean(change_score(e1[:500], burnt2) > threshold) > 0.95
    assert change_direction_consistency(e1[:500], burnt2) > 0.5
    with pytest.raises(ValueError):
        change_score(e1, e1[:10])


# ------------------------------------------------------------------ abstention and bootstrap


def test_reliability_curve_threshold_and_abstention():
    """With κ = 4, answers appear only where precision exceeds 0.75 (doc 10 B8)."""
    curve = ReliabilityCurve(scores=(0.9, 0.97, 0.99), precision=(0.5, 0.8, 0.9))
    assert curve.threshold_score(4) == 0.97
    assert curve.threshold_score(20) is None
    assert abstention_fraction([0.95, 0.98, 0.99, 0.96], 0.97) == 0.5
    assert abstention_fraction([0.99], None) == 1.0
    assert should_show(0.81, 5) and not should_show(0.8, 5)


def test_paired_interval_is_narrower_than_marginal():
    """Shared block difficulty cancels in the paired difference (doc 06 §7)."""
    rng = np.random.default_rng(8)
    difficulty = rng.normal(0, 0.2, 40)
    a = {b: [("c", 0.6 + difficulty[b] + rng.normal(0, 0.01), 1.0)] for b in range(40)}
    c = {b: [("c", 0.55 + difficulty[b] + rng.normal(0, 0.01), 1.0)] for b in range(40)}

    def metric(payloads):
        return float(np.mean([p[0][1] for p in payloads]))

    ia = block_bootstrap(BlockedSample(a, metric), n_boot=500)
    ic = block_bootstrap(BlockedSample(c, metric), n_boot=500)
    diff = paired_block_bootstrap(BlockedSample(a, metric), BlockedSample(c, metric), n_boot=500)
    assert diff.excludes_zero() and diff.point == pytest.approx(0.05, abs=0.01)
    assert (diff.upper - diff.lower) < 0.25 * min(ia.upper - ia.lower, ic.upper - ic.lower)
    assert ia.lower < ic.upper  # the marginal intervals overlap, yet the difference is resolved
    with pytest.raises(ValueError, match="identical blocks"):
        paired_block_bootstrap(BlockedSample(a, metric), BlockedSample({0: c[0]}, metric))
