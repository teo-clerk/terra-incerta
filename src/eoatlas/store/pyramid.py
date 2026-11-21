r"""The aggregation pyramid (doc 05 §3).

Each level stores, per cell, the renormalised mean vector, the homogeneity :math:`\|\mathbf m\|` before
renormalisation and the count of valid native pixels. Every level is aggregated from the **native** vectors,
never from the level below: the mean of means is the mean only when counts are equal.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from eoatlas.embeddings import INT8_STEP


@dataclass(frozen=True)
class PyramidLevel:
    """One level: ``vectors`` ``(H, W, d)`` unit (NaN where empty), ``homogeneity`` and ``count`` ``(H, W)``."""

    factor: int
    vectors: np.ndarray
    homogeneity: np.ndarray
    count: np.ndarray


def aggregate(native: np.ndarray, factor: int) -> PyramidLevel:
    """Aggregate ``(H, W, d)`` native unit vectors (NaN rows are nodata) into ``factor``×``factor`` cells."""
    native = np.asarray(native, dtype=np.float64)
    if native.ndim != 3:
        raise ValueError(f"expected (H, W, d), got {native.shape}")
    h, w, d = native.shape
    if h % factor or w % factor:
        raise ValueError(f"factor {factor} must divide {h}x{w}")
    valid = np.all(np.isfinite(native), axis=-1)
    filled = np.where(valid[..., None], native, 0.0)
    blocks = filled.reshape(h // factor, factor, w // factor, factor, d)
    sums = blocks.sum(axis=(1, 3))
    count = valid.reshape(h // factor, factor, w // factor, factor).sum(axis=(1, 3))
    with np.errstate(invalid="ignore", divide="ignore"):
        mean = sums / count[..., None]
    norm = np.linalg.norm(mean, axis=-1)
    with np.errstate(invalid="ignore", divide="ignore"):
        unit = mean / norm[..., None]
    empty = count == 0
    unit[empty] = np.nan
    norm = np.where(empty, np.nan, norm)
    return PyramidLevel(factor=factor, vectors=unit, homogeneity=norm, count=count.astype(np.int64))


def storage_bytes(n_cells: int, d: int, *, with_homogeneity: bool = True, with_count: bool = True) -> int:
    """On-disk bytes of one int8 level: ``d`` bytes per vector, 1 for homogeneity, 2 for the count."""
    return n_cells * (d + (1 if with_homogeneity else 0) + (2 if with_count else 0))


def pyramid_overhead(levels: int, ratio: int = 100) -> float:
    r"""Total size of a pyramid relative to its finest level: :math:`\sum_{k<\text{levels}} \text{ratio}^{-k}`."""
    return float(sum(ratio ** (-k) for k in range(levels)))


def quantise_homogeneity(h: np.ndarray) -> np.ndarray:
    """Homogeneity in [0, 1] to one unsigned byte (255 = perfectly homogeneous)."""
    return np.clip(np.rint(np.nan_to_num(h, nan=0.0) * 255.0), 0, 255).astype(np.uint8)


__all__ = ["INT8_STEP", "PyramidLevel", "aggregate", "pyramid_overhead", "quantise_homogeneity", "storage_bytes"]
