r"""The embedding correlogram and the block size derived from it (doc 05 §7).

For separation bins :math:`r_k`, the mean cosine :math:`\bar c(r_k)` between cell pairs at that separation,
against the mean cosine :math:`\bar c_\infty` of random pairs (the anisotropic null). The block size
:math:`L` is the smallest separation with :math:`\bar c(L) \le \bar c_\infty + 2\,\mathrm{SE}(\bar c_\infty)`.

**The block size is measured, not chosen.** It is also the retrieval exclusion radius.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass

import numpy as np


@dataclass(frozen=True)
class Correlogram:
    separations_m: tuple[float, ...]
    mean_cosine: tuple[float, ...]
    null_mean: float
    null_se: float
    n_pairs: int

    @property
    def null_level(self) -> float:
        return self.null_mean + 2.0 * self.null_se

    def block_size_m(self) -> float | None:
        """The smallest separation at which the correlogram reaches the null; ``None`` if it never does.

        ``None`` is a result, not a failure to hide: the region is too small for an honest block split at
        this resolution, and the remedy is a second region, never a smaller block (MILESTONES P8-M1).
        """
        for r, c in zip(self.separations_m, self.mean_cosine):
            if c <= self.null_level:
                return r
        return None

    def to_dict(self) -> dict[str, object]:
        return {
            "separations_m": list(self.separations_m),
            "mean_cosine": list(self.mean_cosine),
            "null_mean": self.null_mean,
            "null_se": self.null_se,
            "null_level": self.null_level,
            "n_pairs": self.n_pairs,
            "block_size_m": self.block_size_m(),
        }


def measure_correlogram(
    vectors: np.ndarray,
    cell_m: float,
    separations_m: Sequence[float],
    *,
    n_pairs: int = 20_000,
    seed: int = 0,
) -> Correlogram:
    """Measure :math:`\\bar c(r)` on a gridded ``(H, W, d)`` unit-vector store (NaN = nodata).

    Each pair is an anchor cell and a partner at the bin's separation in a uniformly random direction,
    snapped to the grid; pairs that leave the grid or land on nodata are redrawn.
    """
    vectors = np.asarray(vectors, dtype=np.float64)
    h, w, _ = vectors.shape
    valid = np.all(np.isfinite(vectors), axis=-1)
    if valid.sum() < 2:
        raise ValueError("need at least two valid cells")
    rng = np.random.default_rng(seed)
    valid_rows, valid_cols = np.nonzero(valid)

    def draw(separation_cells: float) -> np.ndarray:
        out: list[np.ndarray] = []
        needed = n_pairs
        for _ in range(50):
            pick = rng.integers(0, valid_rows.size, size=needed * 2)
            r0, c0 = valid_rows[pick], valid_cols[pick]
            theta = rng.uniform(0.0, 2.0 * np.pi, size=pick.size)
            r1 = np.rint(r0 + separation_cells * np.sin(theta)).astype(np.int64)
            c1 = np.rint(c0 + separation_cells * np.cos(theta)).astype(np.int64)
            ok = (r1 >= 0) & (r1 < h) & (c1 >= 0) & (c1 < w)
            r0, c0, r1, c1 = r0[ok], c0[ok], r1[ok], c1[ok]
            ok = valid[r1, c1] & ((r1 != r0) | (c1 != c0))
            cos = np.einsum("ij,ij->i", vectors[r0[ok], c0[ok]], vectors[r1[ok], c1[ok]])
            out.append(cos[:needed])
            needed -= min(needed, cos.size)
            if needed == 0:
                break
        result = np.concatenate(out) if out else np.empty(0)
        if result.size < n_pairs // 2:
            raise ValueError(f"separation {separation_cells:.1f} cells is too large for a {h}x{w} grid")
        return result

    means = tuple(float(draw(r / cell_m).mean()) for r in separations_m)
    pick_a = rng.integers(0, valid_rows.size, size=n_pairs)
    pick_b = rng.integers(0, valid_rows.size, size=n_pairs)
    null = np.einsum(
        "ij,ij->i",
        vectors[valid_rows[pick_a], valid_cols[pick_a]],
        vectors[valid_rows[pick_b], valid_cols[pick_b]],
    )
    return Correlogram(
        separations_m=tuple(float(r) for r in separations_m),
        mean_cosine=means,
        null_mean=float(null.mean()),
        null_se=float(null.std(ddof=1) / np.sqrt(null.size)),
        n_pairs=n_pairs,
    )


def adopted_block_size(correlograms: Sequence[Correlogram]) -> float | None:
    """The largest block size over all embedding families, so the Arena compares models, not split sizes."""
    sizes = [c.block_size_m() for c in correlograms]
    if any(s is None for s in sizes):
        return None
    return max(sizes)  # type: ignore[type-var]
