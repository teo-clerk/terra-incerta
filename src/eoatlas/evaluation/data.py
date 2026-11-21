"""What the Arena reads: one interface over the synthetic world and, later, the real layer store.

Every array is flat in cell-id order on the grid of the requested level (``native`` or ``served``, the
coarser aggregation the public actually gets, row 10). Labels follow doc 05 §6: 1 positive, 0 negative,
-1 excluded.
"""

from __future__ import annotations

from typing import Literal, Protocol

import numpy as np

from eoatlas.store.grid import Grid

Level = Literal["native", "served"]


class ArenaData(Protocol):
    world: str

    def grid(self, level: Level) -> Grid: ...

    def embeddings(self, family: str, year: int, level: Level) -> np.ndarray:
        """``(N, d)`` float32 unit vectors; NaN rows are nodata."""

    def floor_features(self, year: int, level: Level) -> np.ndarray:
        """``(N, 18)`` raw (unstandardised) non-learned features."""

    def env_covariates(self, level: Level) -> np.ndarray:
        """``(N, p)`` the habitat baseline's named covariates (land-cover fractions, elevation, slope, climate)."""

    def class_names(self) -> tuple[str, ...]: ...

    def labels(self, cls: str, level: Level) -> np.ndarray: ...

    def change_labels(self, level: Level) -> np.ndarray:
        """1 burnt between the years (mapped), 0 stable candidate, -1 neither."""

    def text_query(self, cls: str) -> np.ndarray: ...

    def species(self) -> tuple[str, ...]: ...

    def presence_cells(self, species: str, level: Level) -> np.ndarray:
        """Unique cell ids with at least one usable record."""

    def group_record_cells(self, species: str, level: Level) -> np.ndarray:
        """Cell ids (with repeats) of every record of the species' target group."""

    def native_to_served(self, cells: np.ndarray) -> np.ndarray: ...

    def truth_intensity(self, species: str, level: Level) -> np.ndarray | None:
        """The true intensity, known only in a synthetic world; ``None`` for real data."""


def standardise_for_cosine(features: np.ndarray) -> np.ndarray:
    """Z-score each feature over the region, then scale rows to unit length for cosine search."""
    features = np.asarray(features, dtype=np.float64)
    mean = np.nanmean(features, axis=0)
    sd = np.nanstd(features, axis=0)
    z = (features - mean) / np.where(sd > 1e-12, sd, 1.0)
    norm = np.linalg.norm(z, axis=1, keepdims=True)
    return (z / np.maximum(norm, 1e-12)).astype(np.float32)


def pca_int8(vectors: np.ndarray, dims: int = 16, sample: int = 20_000, seed: int = 0) -> np.ndarray:
    """Row 9's serving compression: PCA to ``dims`` (fitted on a sample), renormalise, int8 (doc 01 §7)."""
    from eoatlas.embeddings import l2_normalise, quantise_int8

    vectors = np.asarray(vectors, dtype=np.float64)
    valid = np.all(np.isfinite(vectors), axis=1)
    rng = np.random.default_rng(seed)
    rows = rng.choice(np.flatnonzero(valid), size=min(sample, int(valid.sum())), replace=False)
    mean = vectors[rows].mean(axis=0)
    _, _, vt = np.linalg.svd(vectors[rows] - mean, full_matrices=False)
    projected = np.full((vectors.shape[0], dims), np.nan)
    projected[valid] = l2_normalise((vectors[valid] - mean) @ vt[:dims].T)
    out = np.zeros_like(projected, dtype=np.int8)
    out[valid] = quantise_int8(projected[valid])
    return out
