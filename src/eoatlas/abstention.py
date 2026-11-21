r"""Missing versus wrong: the abstention threshold (doc 00 §6, doc 07 §4).

Showing an answer that is correct with probability :math:`p` costs :math:`(1-p)C_w`; withholding costs
:math:`C_m`. With :math:`\kappa = C_w/C_m` an answer is shown only when :math:`p > p^* = 1 - 1/\kappa`.
The threshold is a design decision (choose :math:`\kappa` and defend it); the Arena supplies :math:`p`.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass

import numpy as np

NOT_ENOUGH_EVIDENCE = "not enough evidence here"


def abstention_threshold(kappa: float) -> float:
    r""":math:`p^* = 1 - 1/\kappa` for a cost ratio :math:`\kappa = C_w / C_m \ge 1`."""
    if kappa < 1.0:
        raise ValueError(f"kappa < 1 means a wrong answer costs less than a blank one; got {kappa}")
    return 1.0 - 1.0 / kappa


def should_show(p_correct: float, kappa: float) -> bool:
    """Whether the expected cost of showing is below the cost of withholding (strict inequality)."""
    return p_correct > abstention_threshold(kappa)


@dataclass(frozen=True)
class ReliabilityCurve:
    """Precision as a function of calibrated score, measured by the Arena on held-out blocks.

    ``scores`` are bin lower edges (ascending, in [0, 1]); ``precision[i]`` is the precision of results
    whose calibrated score is at least ``scores[i]``.
    """

    scores: tuple[float, ...]
    precision: tuple[float, ...]

    def __post_init__(self) -> None:
        if len(self.scores) != len(self.precision) or not self.scores:
            raise ValueError("scores and precision must be non-empty and the same length")
        if any(b < a for a, b in zip(self.scores, self.scores[1:])):
            raise ValueError("scores must be ascending")

    def threshold_score(self, kappa: float) -> float | None:
        """The lowest calibrated score at which precision first exceeds :math:`p^*`; ``None`` if never.

        ``None`` means the layer abstains everywhere: it shows "not enough evidence here".
        """
        p_star = abstention_threshold(kappa)
        for score, precision in zip(self.scores, self.precision):
            if precision > p_star:
                return score
        return None


def abstention_fraction(calibrated_top_scores: Sequence[float], threshold: float | None) -> float:
    """Fraction of queries whose top calibrated score falls below the threshold (they abstain)."""
    scores = np.asarray(calibrated_top_scores, dtype=np.float64)
    if scores.size == 0:
        raise ValueError("need at least one query score")
    if threshold is None:
        return 1.0
    return float(np.mean(scores < threshold))
