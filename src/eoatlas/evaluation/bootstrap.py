r"""The block bootstrap and paired differences (doc 06 §7).

Resample **test blocks** with replacement and recompute the metric on each resample. For a comparison of
two rows, the *same* resampled block indices are used for both and the difference is taken per resample:

.. math:: \Delta^{(b)} = m_i^{(b)} - m_j^{(b)}

Block-to-block variation is shared by both rows and cancels, so the paired interval is far narrower than
two marginal intervals. Every claim that one row beats another rests on a paired interval excluding zero.

Ported in spirit from floodfusion's ``basin_bootstrap_ci`` / ``paired_bootstrap_delta`` (MIT, same author),
generalised from confusion matrices to any metric computed from per-block payloads.
"""

from __future__ import annotations

from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass

import numpy as np


@dataclass(frozen=True)
class Interval:
    point: float
    lower: float
    upper: float

    def excludes_zero(self) -> bool:
        return np.isfinite(self.lower) and np.isfinite(self.upper) and (self.lower > 0 or self.upper < 0)

    def to_dict(self) -> dict[str, float]:
        return {"point": self.point, "lower": self.lower, "upper": self.upper}


@dataclass(frozen=True)
class BlockedSample[T]:
    """Per-block payloads keyed by block id, and the metric that turns a list of payloads into a number."""

    payloads: Mapping[int, T]
    metric: Callable[[Sequence[T]], float]


def _indices(n_blocks: int, n_boot: int, seed: int) -> np.ndarray:
    return np.random.default_rng(seed).integers(0, n_blocks, size=(n_boot, n_blocks))


def _percentiles(values: np.ndarray, alpha: float) -> tuple[float, float]:
    values = values[np.isfinite(values)]
    if values.size == 0:
        return float("nan"), float("nan")
    lo, hi = np.percentile(values, [100 * alpha / 2, 100 * (1 - alpha / 2)])
    return float(lo), float(hi)


def block_bootstrap[T](sample: BlockedSample[T], *, n_boot: int = 1000, alpha: float = 0.05, seed: int = 0) -> Interval:
    """Point estimate on all blocks and the percentile interval over block resamples."""
    keys = sorted(sample.payloads)
    if not keys:
        raise ValueError("block bootstrap needs at least one block")
    if not 0.0 < alpha < 1.0:
        raise ValueError("alpha must lie in (0, 1)")
    payloads = [sample.payloads[k] for k in keys]
    point = sample.metric(payloads)
    reps = np.array([sample.metric([payloads[i] for i in row]) for row in _indices(len(keys), n_boot, seed)])
    return Interval(float(point), *_percentiles(reps, alpha))


def paired_block_bootstrap[T](
    a: BlockedSample[T], b: BlockedSample[T], *, n_boot: int = 1000, alpha: float = 0.05, seed: int = 0
) -> Interval:
    """Interval of :math:`m_a - m_b` with one block resample per replicate, shared by both rows.

    Raises if the two rows were not evaluated on identical blocks: such a comparison means nothing.
    """
    if set(a.payloads) != set(b.payloads):
        only_a = sorted(set(a.payloads) - set(b.payloads))[:5]
        only_b = sorted(set(b.payloads) - set(a.payloads))[:5]
        raise ValueError(f"paired comparison needs identical blocks; only in A: {only_a}, only in B: {only_b}")
    keys = sorted(a.payloads)
    pa, pb = [a.payloads[k] for k in keys], [b.payloads[k] for k in keys]
    point = a.metric(pa) - b.metric(pb)
    reps = np.array([
        a.metric([pa[i] for i in row]) - b.metric([pb[i] for i in row])
        for row in _indices(len(keys), n_boot, seed)
    ])
    return Interval(float(point), *_percentiles(reps, alpha))
