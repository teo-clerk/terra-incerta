r"""What sixty-four numbers measure, and what their similarity does not (doc 01).

Closed forms first, then the array operations that use them. Every boxed result of doc 01 has a
function here and a test in ``tests/test_doc_numbers.py``.
"""

from __future__ import annotations

import math
from typing import Final

import numpy as np

#: AlphaEarth embedding dimension (doc 01 §1; re-verify against the dataset card in SOURCES.md).
ALPHAEARTH_DIM: Final[int] = 64
#: int8 quantisation step for components in [-1, 1] (doc 01 §7).
INT8_STEP: Final[float] = 2.0 / 255.0


# ---------------------------------------------------------------------------------- closed forms


def null_cosine_sd(d: int) -> float:
    r"""Standard deviation of the cosine between independent uniform unit vectors: :math:`1/\sqrt{d}`.

    By symmetry :math:`\mathbb{E}[u_1]=0` and :math:`\mathbb{E}[u_1^2]=1/d` (doc 01 §3). Real embeddings
    occupy a cone, so their measured null is *higher*; this is the isotropic floor, never the null.
    """
    if d < 1:
        raise ValueError(f"dimension must be positive, got {d}")
    return 1.0 / math.sqrt(d)


def expected_null_max(n: int, d: int) -> float:
    r"""Approximate maximum null cosine over an index of ``n`` cells: :math:`\sigma_0\sqrt{2\ln N}` (doc 01 §4).

    The leading term of the Gaussian extreme-value law; quote it to one significant figure only.
    """
    if n < 2:
        raise ValueError(f"index size must be at least 2, got {n}")
    return null_cosine_sd(d) * math.sqrt(2.0 * math.log(n))


def null_max_quantile(n: int, d: int, q: float = 0.5) -> float:
    r"""Exact ``q``-quantile of the maximum null cosine over ``n`` independent cells, isotropic case.

    For uniform unit vectors, :math:`(1+\cos)/2 \sim \mathrm{Beta}\big(\tfrac{d-1}{2}, \tfrac{d-1}{2}\big)`, and the
    maximum of :math:`n` draws has CDF :math:`F^n`, so its quantile is :math:`F^{-1}(q^{1/n})`. The leading-term law
    :func:`expected_null_max` overstates it (erratum E2): at :math:`n = 3.02\times10^7, d = 64` the median is 0.62, not 0.73.
    """
    from scipy.stats import beta

    if n < 1 or not 0.0 < q < 1.0:
        raise ValueError("need n >= 1 and q in (0, 1)")
    a = (d - 1) / 2.0
    return float(2.0 * beta.isf(-np.expm1(np.log(q) / n), a, a) - 1.0)


def aggregated_norm(n: int, mean_pairwise_cosine: float) -> float:
    r"""Norm of the mean of ``n`` unit vectors: :math:`\sqrt{1/n + (1-1/n)\,\bar c}` (doc 01 §5).

    The homogeneity statistic: 1 for a pure cell, about 0.71 for an even split of two orthogonal classes.
    """
    if n < 1:
        raise ValueError(f"n must be positive, got {n}")
    value = 1.0 / n + (1.0 - 1.0 / n) * mean_pairwise_cosine
    if value < -1e-12:
        raise ValueError(f"mean pairwise cosine {mean_pairwise_cosine} is impossible for n={n}")
    return math.sqrt(max(value, 0.0))


def mixed_cell_cosine(f: float, c: float = 0.0) -> float:
    r"""Cosine between a mixed cell's mean and the embedding of an object covering fraction ``f`` (doc 01 §6).

    .. math:: \cos(\mathbf m,\mathbf a) = \frac{f + (1-f)c}{\sqrt{f^2 + (1-f)^2 + 2f(1-f)c}}
    """
    if not 0.0 <= f <= 1.0:
        raise ValueError(f"area fraction must lie in [0, 1], got {f}")
    if not -1.0 <= c <= 1.0:
        raise ValueError(f"cosine must lie in [-1, 1], got {c}")
    numerator = f + (1.0 - f) * c
    denominator = math.sqrt(f * f + (1.0 - f) ** 2 + 2.0 * f * (1.0 - f) * c)
    return numerator / denominator


def smallest_visible_fraction(c: float, d: int, n_sigma: float = 3.0, tol: float = 1e-10) -> float:
    """The area fraction at which :func:`mixed_cell_cosine` first reaches ``n_sigma`` null standard deviations.

    Solved by bisection: the cosine rises monotonically with ``f`` for ``c`` in [0, 1).
    """
    target = n_sigma * null_cosine_sd(d)
    if mixed_cell_cosine(0.0, c) >= target:
        return 0.0
    lo, hi = 0.0, 1.0
    while hi - lo > tol:
        mid = 0.5 * (lo + hi)
        if mixed_cell_cosine(mid, c) < target:
            lo = mid
        else:
            hi = mid
    return hi


def int8_cosine_error_sd(both_quantised: bool = False) -> float:
    r"""Standard deviation of the cosine error from int8 rounding: :math:`\Delta/\sqrt{12}` (doc 01 §7).

    With ``both_quantised`` the two independent rounding errors add in variance (doc 10 B5).
    """
    per_vector = INT8_STEP / math.sqrt(12.0)
    return per_vector * (math.sqrt(2.0) if both_quantised else 1.0)


def prototype_mode_cosine(c: float) -> float:
    r"""Cosine between the normalised mean of two equally weighted modes and either mode: :math:`\sqrt{(1+c)/2}`.

    Why a mean-of-seeds prototype fails for a class with several modes (doc 07 §3).
    """
    if not -1.0 < c <= 1.0:
        raise ValueError(f"mode cosine must lie in (-1, 1], got {c}")
    return math.sqrt((1.0 + c) / 2.0)


# ---------------------------------------------------------------------------------- array operations


def l2_normalise(x: np.ndarray, axis: int = -1, eps: float = 1e-12) -> np.ndarray:
    """Return ``x`` scaled to unit length along ``axis`` (a new array; the input is not modified)."""
    x = np.asarray(x, dtype=np.float64)
    norm = np.linalg.norm(x, axis=axis, keepdims=True)
    return x / np.maximum(norm, eps)


def aggregate_cell(vectors: np.ndarray) -> tuple[np.ndarray, float, int]:
    """Aggregate the native unit vectors of one cell (doc 05 §3).

    Parameters
    ----------
    vectors
        ``(n, d)`` native unit vectors; rows containing any NaN are nodata and are skipped.

    Returns
    -------
    mean_unit, homogeneity, count
        The renormalised mean (for cosine search), the norm *before* renormalisation (the free
        mixed-pixel detector of doc 01 §5) and the count of valid native pixels.
    """
    vectors = np.asarray(vectors, dtype=np.float64)
    if vectors.ndim != 2:
        raise ValueError(f"expected (n, d) vectors, got shape {vectors.shape}")
    valid = vectors[np.all(np.isfinite(vectors), axis=1)]
    if valid.shape[0] == 0:
        return np.full(vectors.shape[1], np.nan), float("nan"), 0
    mean = valid.mean(axis=0)
    norm = float(np.linalg.norm(mean))
    return mean / max(norm, 1e-12), norm, int(valid.shape[0])


def quantise_int8(x: np.ndarray) -> np.ndarray:
    """Quantise components in [-1, 1] to int8 on the 255-level grid of doc 01 §7."""
    x = np.asarray(x, dtype=np.float64)
    if np.nanmax(np.abs(x)) > 1.0 + 1e-9:
        raise ValueError("int8 quantisation expects components in [-1, 1]; normalise first")
    return np.clip(np.rint(x / INT8_STEP), -127, 127).astype(np.int8)


def dequantise_int8(q: np.ndarray) -> np.ndarray:
    """Inverse of :func:`quantise_int8` (up to rounding)."""
    return np.asarray(q, dtype=np.float64) * INT8_STEP


def random_pair_cosines(x: np.ndarray, n_pairs: int, seed: int = 0) -> np.ndarray:
    """Cosines of ``n_pairs`` random distinct pairs of rows of unit vectors ``x``: the measured null."""
    x = np.asarray(x, dtype=np.float64)
    if x.shape[0] < 2:
        raise ValueError("need at least two vectors to form a pair")
    rng = np.random.default_rng(seed)
    i = rng.integers(0, x.shape[0], size=n_pairs)
    j = rng.integers(0, x.shape[0] - 1, size=n_pairs)
    j = j + (j >= i)  # distinct partner without rejection
    return np.einsum("ij,ij->i", x[i], x[j])
