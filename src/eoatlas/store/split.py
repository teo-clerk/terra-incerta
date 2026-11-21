"""The frozen spatial-block split (doc 05 §8).

A square grid of side ``L`` is laid on the store CRS, each block is assigned to one of five folds with a
fixed seed, and the assignment is written once as canonical JSON with its SHA-256. Every later job reads
the file and checks the hash; a changed hash is a changed experiment.

Departure from doc 05 §8, recorded: the file is ``split.json`` rather than Parquet, because canonical JSON
hashes identically across library versions and a split has one row per *block* (hundreds), not per cell.
"""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np

SPLIT_FORMAT = "eoatlas-split/1"


@dataclass(frozen=True)
class BlockSplit:
    """Fold of every block, keyed by ``(block_row, block_col)`` on a grid of side ``block_m``."""

    block_m: float
    origin_x: float
    origin_y: float
    n_folds: int
    seed: int
    folds: dict[tuple[int, int], int]

    def block_of(self, x: np.ndarray, y: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        bx = np.floor((np.asarray(x) - self.origin_x) / self.block_m).astype(np.int64)
        by = np.floor((self.origin_y - np.asarray(y)) / self.block_m).astype(np.int64)
        return by, bx

    def block_id(self, x: np.ndarray, y: np.ndarray) -> np.ndarray:
        """A single integer per point (``block_row * 100_000 + block_col``), stable across levels."""
        by, bx = self.block_of(x, y)
        return by * 100_000 + bx

    def fold_of(self, x: np.ndarray, y: np.ndarray) -> np.ndarray:
        """Fold per point; -1 for points in blocks the split does not know (outside the region)."""
        by, bx = self.block_of(x, y)
        lookup = self.folds
        return np.array([lookup.get((int(r), int(c)), -1) for r, c in zip(np.ravel(by), np.ravel(bx))],
                        dtype=np.int64).reshape(np.shape(by))

    def to_json(self) -> str:
        payload = {
            "format": SPLIT_FORMAT,
            "block_m": self.block_m,
            "origin_x": self.origin_x,
            "origin_y": self.origin_y,
            "n_folds": self.n_folds,
            "seed": self.seed,
            "blocks": [[r, c, f] for (r, c), f in sorted(self.folds.items())],
        }
        return json.dumps(payload, sort_keys=True, separators=(",", ":"))


def make_block_split(
    cell_centres: np.ndarray, block_m: float, *, origin: tuple[float, float], n_folds: int = 5, seed: int = 0
) -> BlockSplit:
    """Assign every block that contains at least one cell centre to a fold, balanced by a seeded shuffle."""
    if block_m <= 0:
        raise ValueError("block size must be positive")
    if n_folds < 2:
        raise ValueError("need at least two folds")
    x, y = np.asarray(cell_centres)[:, 0], np.asarray(cell_centres)[:, 1]
    by = np.floor((origin[1] - y) / block_m).astype(np.int64)
    bx = np.floor((x - origin[0]) / block_m).astype(np.int64)
    blocks = sorted({(int(r), int(c)) for r, c in zip(by, bx)})
    if len(blocks) < n_folds:
        raise ValueError(f"{len(blocks)} blocks cannot fill {n_folds} folds; the region is too small for L={block_m}")
    order = np.random.default_rng(seed).permutation(len(blocks))
    folds = {blocks[i]: int(rank % n_folds) for rank, i in enumerate(order)}
    return BlockSplit(block_m, float(origin[0]), float(origin[1]), n_folds, seed, folds)


def sha256_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def sha256_file(path: Path | str) -> str:
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def freeze_split(split: BlockSplit, path: Path | str) -> str:
    """Write the split once and return its SHA-256. Refuses to overwrite a different frozen split."""
    path = Path(path)
    text = split.to_json()
    if path.exists() and path.read_text(encoding="utf-8") != text:
        raise FileExistsError(
            f"{path} already holds a different frozen split; a split is never regenerated (doc 05 §8). "
            "Record a deviation and write the new one under a new name."
        )
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    return sha256_text(text)


def load_split(path: Path | str, *, expected_sha256: str | None = None) -> BlockSplit:
    """Read a frozen split, refusing it if its hash differs from the one recorded in the protocol."""
    path = Path(path)
    text = path.read_text(encoding="utf-8")
    digest = sha256_text(text)
    if expected_sha256 is not None and digest != expected_sha256:
        raise ValueError(f"split hash {digest} differs from the recorded {expected_sha256}: changed experiment")
    raw = json.loads(text)
    if raw.get("format") != SPLIT_FORMAT:
        raise ValueError(f"{path}: not an eoatlas split")
    folds = {(int(r), int(c)): int(f) for r, c, f in raw["blocks"]}
    return BlockSplit(raw["block_m"], raw["origin_x"], raw["origin_y"], raw["n_folds"], raw["seed"], folds)
