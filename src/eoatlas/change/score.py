r"""Inter-annual change: :math:`s = 1 - \cos(\mathbf e_1, \mathbf e_2)`, calibrated on stable cells (doc 07 §6).

The threshold :math:`s^*` is the :math:`(1-\alpha)` quantile of the score on cells labelled stable, so a
fraction :math:`\alpha` of stable cells is flagged *by construction*; the Arena measures how many burnt cells
exceed it.
"""

from __future__ import annotations

import numpy as np


def change_score(e1: np.ndarray, e2: np.ndarray) -> np.ndarray:
    """Per-cell :math:`1 - \\cos` between two years of unit vectors (``(..., d)``); NaN where either is nodata."""
    e1 = np.asarray(e1, dtype=np.float64)
    e2 = np.asarray(e2, dtype=np.float64)
    if e1.shape != e2.shape:
        raise ValueError(f"years must share a grid; got {e1.shape} and {e2.shape}")
    return 1.0 - np.sum(e1 * e2, axis=-1)


def null_threshold(stable_scores: np.ndarray, alpha: float = 0.01) -> float:
    """The :math:`(1-\\alpha)` quantile of the change score on stable cells."""
    stable_scores = np.asarray(stable_scores, dtype=np.float64)
    stable_scores = stable_scores[np.isfinite(stable_scores)]
    if stable_scores.size == 0:
        raise ValueError("no stable cells to calibrate against")
    if not 0.0 < alpha < 1.0:
        raise ValueError("alpha must lie in (0, 1)")
    return float(np.quantile(stable_scores, 1.0 - alpha))


def change_direction_consistency(e1: np.ndarray, e2: np.ndarray) -> float:
    """Mean pairwise cosine of the change vectors :math:`\\delta = e_2 - e_1` over a set of cells.

    Change-by-example search works only where a kind of change moves embeddings in a consistent direction;
    measure this on burnt cells before showing the mode to anyone (doc 07 §6).
    """
    delta = np.asarray(e2, dtype=np.float64) - np.asarray(e1, dtype=np.float64)
    norms = np.linalg.norm(delta, axis=1, keepdims=True)
    unit = delta / np.maximum(norms, 1e-12)
    n = unit.shape[0]
    if n < 2:
        raise ValueError("need at least two changed cells")
    s = unit.sum(axis=0)
    return float((s @ s - n) / (n * (n - 1)))
