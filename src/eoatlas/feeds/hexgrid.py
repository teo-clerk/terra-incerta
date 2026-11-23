"""The interference map's grid (fusion phase 7, stage 3): pointy-top hexagons of one edge length in a Lambert azimuthal
equal-area plane on the sphere, centred at 52° N 10° E as the EU's equal-area grid is (EPSG:3035, which uses the
ellipsoid; a sphere of the authalic radius is close enough for cells of tens of kilometres). Every cell has the same
area on the ground. Over Europe the shapes stay near-regular; the plane is not meant for the far side of the Earth.

The job's own grid, not H3 (no new dependency): a cell's shape differs from gpsjam.org's, its bands and the classifier
are the same (gnss.py)."""

from __future__ import annotations

import math
import re

R_M = 6_371_007.181
"""The authalic sphere's radius (GRS 80): areas on it equal the ellipsoid's."""
LAT0 = math.radians(52.0)
LON0 = math.radians(10.0)
_SQRT3 = math.sqrt(3.0)
_ID = re.compile(r"^e(\d{1,3}):(-?\d{1,6}),(-?\d{1,6})\Z")

Cell = tuple[int, int]
"""Axial coordinates (q, r) of a hexagon."""


def forward(lat: float, lon: float) -> tuple[float, float]:
    """A place's (x east, y north) in the plane, in metres."""
    phi, lam = math.radians(lat), math.radians(lon) - LON0
    cos_c = math.sin(LAT0) * math.sin(phi) + math.cos(LAT0) * math.cos(phi) * math.cos(lam)
    k = math.sqrt(2.0 / (1.0 + cos_c))
    x = R_M * k * math.cos(phi) * math.sin(lam)
    y = R_M * k * (math.cos(LAT0) * math.sin(phi) - math.sin(LAT0) * math.cos(phi) * math.cos(lam))
    return x, y


def inverse(x: float, y: float) -> tuple[float, float]:
    """The place at (x, y) in the plane, as (lat, lon) in degrees."""
    rho = math.hypot(x, y)
    if rho == 0.0:
        return math.degrees(LAT0), math.degrees(LON0)
    c = 2.0 * math.asin(min(1.0, rho / (2.0 * R_M)))
    phi = math.asin(math.cos(c) * math.sin(LAT0) + y * math.sin(c) * math.cos(LAT0) / rho)
    lam = LON0 + math.atan2(x * math.sin(c), rho * math.cos(LAT0) * math.cos(c) - y * math.sin(LAT0) * math.sin(c))
    lon = (math.degrees(lam) + 540.0) % 360.0 - 180.0
    return math.degrees(phi), lon


def _axial_round(q: float, r: float) -> Cell:
    """The hexagon holding fractional axial coordinates: cube rounding, the coordinate furthest off fixed by the others."""
    s = -q - r
    rq, rr, rs = round(q), round(r), round(s)
    dq, dr, ds = abs(rq - q), abs(rr - r), abs(rs - s)
    if dq > dr and dq > ds:
        rq = -rr - rs
    elif dr > ds:
        rr = -rq - rs
    return int(rq), int(rr)


def cell_of(lat: float, lon: float, edge_km: float) -> Cell:
    """The cell holding a place."""
    x, y = forward(lat, lon)
    size = edge_km * 1000.0
    q = (_SQRT3 / 3.0 * x - y / 3.0) / size
    r = (2.0 / 3.0 * y) / size
    return _axial_round(q, r)


def _centre_xy(cell: Cell, edge_km: float) -> tuple[float, float]:
    q, r = cell
    size = edge_km * 1000.0
    return size * _SQRT3 * (q + r / 2.0), size * 1.5 * r


def centre(cell: Cell, edge_km: float) -> tuple[float, float]:
    """A cell's centre, as (lat, lon)."""
    return inverse(*_centre_xy(cell, edge_km))


def ring(cell: Cell, edge_km: float) -> list[tuple[float, float]]:
    """A cell's six corners, (lat, lon) in order, starting at its top."""
    cx, cy = _centre_xy(cell, edge_km)
    size = edge_km * 1000.0
    corners = []
    for i in range(6):
        angle = math.radians(90.0 - 60.0 * i)
        corners.append(inverse(cx + size * math.cos(angle), cy + size * math.sin(angle)))
    return corners


def cell_area_km2(edge_km: float) -> float:
    """Every cell's area on the ground (the plane keeps areas)."""
    return 3.0 * _SQRT3 / 2.0 * edge_km**2


def cell_id(cell: Cell, edge_km: float) -> str:
    """``e25:12,-3``: the edge in whole kilometres, then the axial coordinates."""
    if edge_km != int(edge_km):
        raise ValueError("a cell's edge is a whole number of kilometres")
    return f"e{int(edge_km)}:{cell[0]},{cell[1]}"


def parse_id(text: str) -> tuple[Cell, float] | None:
    m = _ID.match(text)
    return ((int(m.group(2)), int(m.group(3))), float(m.group(1))) if m else None
