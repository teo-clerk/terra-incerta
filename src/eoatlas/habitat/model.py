r"""Background sampling and the L2-regularised logistic habitat head (doc 02 §3-4, doc 07 §5).

Presences against background identify the **slopes** of the log-intensity and not its intercept, so the
output is a *relative* suitability: it ranks locations and is displayed as a rank, never as a probability
of presence. With uniform background the slopes absorb observer effort :math:`\log b(x)`; target-group
background cancels :math:`b` at the price of modelling :math:`\lambda/\lambda_g`.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass

import numpy as np
from scipy.optimize import minimize
from scipy.special import expit, log_expit

LEGEND = "relative habitat suitability (rank, not a probability of presence)"


def uniform_background(valid_cells: np.ndarray, m: int, seed: int) -> np.ndarray:
    """``m`` cell indices uniform over **area**: on the equal-area store grid every cell has equal area.

    Sampling uniformly over Web Mercator pixels would instead oversample the north by sec²φ (doc 05 §4).
    """
    valid_cells = np.asarray(valid_cells)
    if valid_cells.size == 0:
        raise ValueError("no valid cells to sample background from")
    return np.random.default_rng(seed).choice(valid_cells, size=m, replace=True)


def target_group_background(group_record_cells: np.ndarray, m: int, seed: int) -> np.ndarray:
    """``m`` cells drawn from the records of every species in the target group (shares their observers)."""
    group_record_cells = np.asarray(group_record_cells)
    if group_record_cells.size == 0:
        raise ValueError("the target group has no records")
    return np.random.default_rng(seed).choice(group_record_cells, size=m, replace=True)


@dataclass(frozen=True)
class LogisticHead:
    """A fitted presence-background logistic model; ``intercept`` is not identified and must not be shown."""

    weights: np.ndarray
    intercept: float
    mean: np.ndarray
    scale: np.ndarray
    l2: float

    def decision(self, features: np.ndarray) -> np.ndarray:
        """The linear predictor without the intercept: a relative log-intensity, comparable within one model."""
        return ((np.asarray(features, dtype=np.float64) - self.mean) / self.scale) @ self.weights


def fit_logistic(presence: np.ndarray, background: np.ndarray, l2: float = 1.0) -> LogisticHead:
    """L2-regularised logistic regression, presences and background weighted to equal total weight.

    Features are standardised on the pooled sample; the penalty is :math:`\\tfrac{l2}{2}\\|w\\|^2` per unit of
    total weight. Solved with L-BFGS on the exact gradient.
    """
    presence = np.asarray(presence, dtype=np.float64)
    background = np.asarray(background, dtype=np.float64)
    if presence.shape[0] == 0 or background.shape[0] == 0:
        raise ValueError("need presences and background")
    x = np.vstack([presence, background])
    y = np.concatenate([np.ones(presence.shape[0]), np.zeros(background.shape[0])])
    sw = np.concatenate([np.full(presence.shape[0], 0.5 / presence.shape[0]),
                         np.full(background.shape[0], 0.5 / background.shape[0])])
    mean, scale = x.mean(axis=0), x.std(axis=0)
    scale = np.where(scale > 1e-12, scale, 1.0)
    z = np.ascontiguousarray((x - mean) / scale, dtype=np.float32)  # float32 products; float64 accumulation
    d = z.shape[1]

    def objective(theta: np.ndarray) -> tuple[float, np.ndarray]:
        w, b = theta[:d], theta[d]
        eta = (z @ w.astype(np.float32)).astype(np.float64) + b
        loss = -np.sum(sw * (y * log_expit(eta) + (1 - y) * log_expit(-eta))) + 0.5 * l2 * (w @ w)
        r = sw * (expit(eta) - y)
        grad_w = (z.T @ r.astype(np.float32)).astype(np.float64)
        return float(loss), np.concatenate([grad_w + l2 * w, [r.sum()]])

    res = minimize(objective, np.zeros(d + 1), jac=True, method="L-BFGS-B", options={"maxiter": 500})
    return LogisticHead(res.x[:d].copy(), float(res.x[d]), mean, scale, l2)


def choose_l2(
    features: np.ndarray,
    presence_cells: np.ndarray,
    background_cells: np.ndarray,
    cell_fold: np.ndarray,
    grid: Sequence[float] = (0.01, 0.1, 1.0, 10.0),
) -> float:
    """Pick the penalty by inner cross-validation over the given (training-only) folds, scored by AUC."""
    folds = np.unique(cell_fold[np.concatenate([presence_cells, background_cells])])
    folds = folds[folds >= 0]
    if folds.size < 2:
        return float(grid[len(grid) // 2])
    best, best_score = float(grid[0]), -np.inf
    for l2 in grid:
        scores = []
        for f in folds:
            p_tr, p_te = presence_cells[cell_fold[presence_cells] != f], presence_cells[cell_fold[presence_cells] == f]
            b_tr, b_te = background_cells[cell_fold[background_cells] != f], background_cells[cell_fold[background_cells] == f]
            if min(p_tr.size, p_te.size, b_tr.size, b_te.size) == 0:
                continue
            head = fit_logistic(features[p_tr], features[b_tr], l2)
            sp, sb = head.decision(features[p_te]), head.decision(features[b_te])
            scores.append(np.mean(sp[:, None] > sb[None, :]) + 0.5 * np.mean(sp[:, None] == sb[None, :]))
        score = float(np.mean(scores)) if scores else -np.inf
        if score > best_score:
            best, best_score = float(l2), score
    return best
