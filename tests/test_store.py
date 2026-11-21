"""The layer store: grid round trip, pyramid, correlogram and the frozen split (doc 05)."""

import json

import numpy as np
import pytest

from eoatlas.embeddings import aggregate_cell, l2_normalise
from eoatlas.store.correlogram import adopted_block_size, measure_correlogram
from eoatlas.store.grid import Grid, from_store, to_store
from eoatlas.store.pyramid import aggregate
from eoatlas.store.split import freeze_split, load_split, make_block_split


def test_coordinate_round_trip_below_1e6_degrees():
    """P8-M1 acceptance: a store-grid ↔ geographic round trip is below 1e-6 degrees."""
    lon = np.array([7.5, 12.5, 15.6, 18.4])
    lat = np.array([45.9, 41.9, 38.1, 40.3])
    x, y = to_store(lon, lat)
    lon2, lat2 = from_store(x, y)
    assert np.max(np.abs(lon2 - lon)) < 1e-6
    assert np.max(np.abs(lat2 - lat)) < 1e-6


def test_grid_locate_inverts_centre():
    """The centre of a cell locates back to that cell; outside points are flagged."""
    grid = Grid(1000.0, 5000.0, 100.0, 40, 30)
    rows, cols = np.array([0, 7, 39]), np.array([0, 12, 29])
    x, y = grid.centre(rows, cols)
    r, c, inside = grid.locate(x, y)
    assert np.array_equal(r, rows) and np.array_equal(c, cols) and inside.all()
    assert not grid.locate(np.array([0.0]), np.array([0.0]))[2][0]


def test_coarsen_requires_a_divisor():
    """A pyramid level must tile the native grid exactly."""
    grid = Grid(0, 0, 10, 40, 40)
    assert grid.coarsen(10).cell_m == 100
    with pytest.raises(ValueError):
        grid.coarsen(3)


def test_pyramid_matches_cell_aggregation_and_skips_nodata():
    """Each coarse cell equals the aggregation of its native vectors; NaN pixels are not counted."""
    rng = np.random.default_rng(0)
    native = l2_normalise(rng.standard_normal((8, 8, 5)))
    native[0, 0] = np.nan
    level = aggregate(native, 4)
    unit, norm, count = aggregate_cell(native[:4, :4].reshape(-1, 5))
    assert count == 15 and level.count[0, 0] == 15
    assert np.allclose(level.vectors[0, 0], unit)
    assert level.homogeneity[0, 0] == pytest.approx(norm)


def test_homogeneity_of_a_two_class_cell():
    """An even split of two orthogonal classes over 100 pixels gives ‖m‖ ≈ 0.71 (doc 01 §5)."""
    a, b = np.eye(4)[0], np.eye(4)[1]
    cell = np.array([a] * 50 + [b] * 50)
    _, norm, _ = aggregate_cell(cell)
    assert norm == pytest.approx(np.sqrt(0.5), abs=1e-9)


def _smooth_world(size=96, sigma=4.0, d=16, seed=0):
    from scipy.ndimage import gaussian_filter

    rng = np.random.default_rng(seed)
    fields = np.stack([gaussian_filter(rng.standard_normal((size, size)), sigma) for _ in range(d)], axis=-1)
    return l2_normalise(fields)


def test_correlogram_reaches_null_beyond_the_correlation_length():
    """A smooth field correlates at short range and reaches the null at a few correlation lengths."""
    world = _smooth_world()
    corr = measure_correlogram(world, 100.0, [100 * i for i in range(1, 40)], n_pairs=4000, seed=1)
    assert corr.mean_cosine[0] > 0.8
    block = corr.block_size_m()
    assert block is not None and 600 <= block <= 3000
    assert adopted_block_size([corr, corr]) == block


def test_correlogram_reports_none_when_region_is_too_small():
    """If the null is never reached, the answer is None — never a smaller block (MILESTONES P8-M1)."""
    world = _smooth_world(size=48, sigma=20.0)
    corr = measure_correlogram(world, 100.0, [100 * i for i in range(1, 6)], n_pairs=2000)
    assert corr.block_size_m() is None
    assert adopted_block_size([corr]) is None


def test_split_is_frozen_and_hash_checked(tmp_path):
    """The split round-trips, refuses a different overwrite, and refuses a hash mismatch."""
    grid = Grid(0.0, 10_000.0, 100.0, 100, 100)
    split = make_block_split(grid.all_centres(), 2000.0, origin=(0.0, 10_000.0), seed=3)
    assert len(split.folds) == 25 and set(split.folds.values()) == set(range(5))
    path = tmp_path / "split.json"
    digest = freeze_split(split, path)
    assert freeze_split(split, path) == digest  # identical re-freeze is harmless
    other = make_block_split(grid.all_centres(), 2000.0, origin=(0.0, 10_000.0), seed=4)
    with pytest.raises(FileExistsError):
        freeze_split(other, path)
    loaded = load_split(path, expected_sha256=digest)
    assert loaded.folds == split.folds
    with pytest.raises(ValueError, match="changed experiment"):
        load_split(path, expected_sha256="0" * 64)
    assert json.loads(path.read_text())["format"] == "eoatlas-split/1"


def test_fold_lookup_and_block_ids():
    """Cells in one block share a block id and a fold; unknown blocks get fold -1."""
    grid = Grid(0.0, 1000.0, 100.0, 10, 10)
    split = make_block_split(grid.all_centres(), 500.0, origin=(0.0, 1000.0), n_folds=2, seed=0)
    x, y = np.array([50.0, 450.0, 550.0]), np.array([950.0, 550.0, 950.0])
    ids = split.block_id(x, y)
    assert ids[0] == ids[1] != ids[2]
    folds = split.fold_of(x, y)
    assert folds[0] == folds[1]
    assert split.fold_of(np.array([-500.0]), np.array([950.0]))[0] == -1


def test_split_needs_enough_blocks():
    """A region with fewer blocks than folds cannot be split honestly."""
    grid = Grid(0.0, 1000.0, 100.0, 10, 10)
    with pytest.raises(ValueError, match="too small"):
        make_block_split(grid.all_centres(), 1000.0, origin=(0.0, 1000.0))
