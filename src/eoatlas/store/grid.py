r"""One equal-area grid for everything (doc 05 §4).

The store lives on EPSG:3035 (ETRS89-LAEA). Background points must be uniform over *area*; sampled
uniformly over Web Mercator they oversample high latitudes by :math:`\sec^2\varphi`.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from functools import lru_cache
from typing import Final

import numpy as np

STORE_CRS: Final[str] = "EPSG:3035"


def mercator_area_inflation(lat_deg: float) -> float:
    r"""Factor by which Web Mercator inflates true area at latitude :math:`\varphi`: :math:`\sec^2\varphi`."""
    if not -85.06 <= lat_deg <= 85.06:
        raise ValueError(f"Web Mercator is undefined at latitude {lat_deg}")
    return 1.0 / math.cos(math.radians(lat_deg)) ** 2


def mercator_oversampling_ratio(lat_north: float, lat_south: float) -> float:
    """How many more Mercator-uniform background points land per true km² at the north than at the south."""
    return mercator_area_inflation(lat_north) / mercator_area_inflation(lat_south)


@lru_cache(maxsize=4)
def _transformer(src: str, dst: str):  # pragma: no cover - thin cache over pyproj
    from pyproj import Transformer

    return Transformer.from_crs(src, dst, always_xy=True)


def to_store(lon: np.ndarray | float, lat: np.ndarray | float) -> tuple[np.ndarray, np.ndarray]:
    """Geographic (EPSG:4326, lon/lat order) to store coordinates in metres."""
    x, y = _transformer("EPSG:4326", STORE_CRS).transform(lon, lat)
    return np.asarray(x), np.asarray(y)


def from_store(x: np.ndarray | float, y: np.ndarray | float) -> tuple[np.ndarray, np.ndarray]:
    """Store coordinates in metres back to geographic lon/lat."""
    lon, lat = _transformer(STORE_CRS, "EPSG:4326").transform(x, y)
    return np.asarray(lon), np.asarray(lat)


@dataclass(frozen=True)
class Grid:
    """A regular grid on the store CRS: cell ``(row, col)`` has its centre at ``(x0 + (col+½)s, y0 - (row+½)s)``.

    ``x0, y0`` are the coordinates of the grid's top-left corner; rows run southwards.
    """

    x0: float
    y0: float
    cell_m: float
    height: int
    width: int

    def __post_init__(self) -> None:
        if self.cell_m <= 0 or self.height <= 0 or self.width <= 0:
            raise ValueError("cell size and grid shape must be positive")

    @property
    def n_cells(self) -> int:
        return self.height * self.width

    def cell_id(self, row: np.ndarray | int, col: np.ndarray | int) -> np.ndarray:
        return np.asarray(row) * self.width + np.asarray(col)

    def row_col(self, cell_id: np.ndarray | int) -> tuple[np.ndarray, np.ndarray]:
        cell_id = np.asarray(cell_id)
        return cell_id // self.width, cell_id % self.width

    def centre(self, row: np.ndarray | int, col: np.ndarray | int) -> tuple[np.ndarray, np.ndarray]:
        x = self.x0 + (np.asarray(col) + 0.5) * self.cell_m
        y = self.y0 - (np.asarray(row) + 0.5) * self.cell_m
        return x, y

    def locate(self, x: np.ndarray | float, y: np.ndarray | float) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        """Row, column and an inside-the-grid mask for store coordinates."""
        col = np.floor((np.asarray(x) - self.x0) / self.cell_m).astype(np.int64)
        row = np.floor((self.y0 - np.asarray(y)) / self.cell_m).astype(np.int64)
        inside = (row >= 0) & (row < self.height) & (col >= 0) & (col < self.width)
        return row, col, inside

    def coarsen(self, factor: int) -> Grid:
        """The pyramid level above: ``factor``² native cells per coarse cell."""
        if factor < 1 or self.height % factor or self.width % factor:
            raise ValueError(f"factor {factor} must divide the grid shape {self.height}x{self.width}")
        return Grid(self.x0, self.y0, self.cell_m * factor, self.height // factor, self.width // factor)

    def all_centres(self) -> np.ndarray:
        """``(n_cells, 2)`` centre coordinates in cell-id order."""
        rows, cols = np.divmod(np.arange(self.n_cells), self.width)
        x, y = self.centre(rows, cols)
        return np.column_stack([x, y])
