r"""An exact inner-product index with a measured null and calibrated scores (doc 07 §2, §4).

A raw cosine never reaches the user interface: in an index of :math:`N` cells, pure noise reaches
:math:`\sigma_0\sqrt{2\ln N}` (doc 01 §4). A result's **calibrated score** is the quantile of its similarity
in the null measured on random query-candidate pairs of *this* index.

The exact scan is used unless its measured latency misses the budget: it has no recall loss and nothing to
tune. Vectors may be held as int8 (64 bytes per cell); scoring dequantises on the fly.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass

import numpy as np

from eoatlas.embeddings import dequantise_int8, l2_normalise, random_pair_cosines

#: Pairs used to measure an index's null (doc 07 §4).
NULL_PAIRS = 100_000


@dataclass(frozen=True)
class SearchResult:
    indices: np.ndarray
    similarities: np.ndarray
    calibrated: np.ndarray


class ExactIndex:
    """Exact cosine search over ``(N, d)`` unit vectors (float or int8) with centre coordinates ``(N, 2)``."""

    def __init__(self, vectors: np.ndarray, coords: np.ndarray, *, null_seed: int = 0) -> None:
        vectors = np.asarray(vectors)
        if vectors.ndim != 2 or coords.shape != (vectors.shape[0], 2):
            raise ValueError("vectors must be (N, d) and coords (N, 2)")
        self._int8 = vectors.dtype == np.int8
        self._vectors = vectors if self._int8 else np.asarray(vectors, dtype=np.float32)
        self.coords = np.asarray(coords, dtype=np.float64)
        self.valid = np.all(np.isfinite(self.dense(np.arange(vectors.shape[0]))), axis=1)
        valid_rows = self.dense(np.flatnonzero(self.valid))
        self.null = np.sort(random_pair_cosines(valid_rows, min(NULL_PAIRS, 10 * valid_rows.shape[0]), seed=null_seed))

    @property
    def size(self) -> int:
        return int(self._vectors.shape[0])

    @property
    def dim(self) -> int:
        return int(self._vectors.shape[1])

    @property
    def nbytes(self) -> int:
        return int(self._vectors.nbytes)

    def dense(self, rows: np.ndarray) -> np.ndarray:
        block = self._vectors[rows]
        return dequantise_int8(block).astype(np.float32) if self._int8 else block

    def similarities(self, queries: np.ndarray) -> np.ndarray:
        """``(Q, N)`` cosines of unit queries against every cell (NaN for nodata cells)."""
        queries = np.atleast_2d(np.asarray(queries, dtype=np.float32))
        out = np.empty((queries.shape[0], self.size), dtype=np.float32)
        step = 65_536
        for start in range(0, self.size, step):
            rows = np.arange(start, min(start + step, self.size))
            block = np.nan_to_num(self.dense(rows), nan=0.0)
            out[:, rows] = queries @ block.T
        out[:, ~self.valid] = np.nan
        return out

    def calibrate(self, similarities: np.ndarray) -> np.ndarray:
        """Quantile of each similarity in this index's measured null, in [0, 1]."""
        return np.searchsorted(self.null, np.asarray(similarities, dtype=np.float64), side="right") / self.null.size

    def null_quantile(self, q: float) -> float:
        return float(np.quantile(self.null, q))

    def search(self, query: np.ndarray, k: int, *, exclude_within_m: float | None = None,
               query_xy: Sequence[float] | None = None) -> SearchResult:
        """Top ``k`` cells for one unit query, optionally excluding a radius around a query location."""
        sims = self.similarities(query)[0].astype(np.float64)
        if exclude_within_m is not None:
            if query_xy is None:
                raise ValueError("an exclusion radius needs the query location")
            dist2 = np.sum((self.coords - np.asarray(query_xy)) ** 2, axis=1)
            sims[dist2 <= exclude_within_m**2] = np.nan
        sims = np.where(np.isfinite(sims), sims, -np.inf)
        top = np.argpartition(-sims, min(k, sims.size - 1))[:k]
        top = top[np.argsort(-sims[top], kind="stable")]
        top = top[np.isfinite(sims[top])]
        return SearchResult(top, sims[top], self.calibrate(sims[top]))


def prototype_query(seeds: np.ndarray) -> np.ndarray:
    r"""Mean-of-seeds prototype :math:`\mathbf p = \sum_k \mathbf s_k / \|\sum_k \mathbf s_k\|` (doc 07 §3)."""
    return l2_normalise(np.asarray(seeds, dtype=np.float64).sum(axis=0))


def max_over_seeds(index: ExactIndex, seeds: np.ndarray) -> np.ndarray:
    r"""Score every cell by :math:`\max_k \cos(\mathbf x, \mathbf s_k)`, which keeps every mode of a class."""
    return np.nanmax(index.similarities(seeds), axis=0)


def recall_at_k(exact: np.ndarray, approximate: np.ndarray) -> float:
    """Fraction of the exact top-k recovered by an approximate index (doc 07 §2)."""
    exact_set = set(np.asarray(exact).tolist())
    if not exact_set:
        raise ValueError("exact result is empty")
    return len(exact_set & set(np.asarray(approximate).tolist())) / len(exact_set)
