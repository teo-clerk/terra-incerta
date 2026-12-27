"""Mapped areas made small enough for a phone: polygons read from WKB, their area measured, the largest kept and their
outlines simplified until they fit a number of vertices. Written with NumPy, because one flood can come as two million
vertices traced from an image's own pixels. What is lost is measured (``hectares`` before and after), so the page can
say it."""

from __future__ import annotations

import struct
from itertools import pairwise

import numpy as np

from eoatlas.feeds import outside as od

Ring = list[list[float]]
Patch = list[np.ndarray]
"""A polygon's rings as (n, 2) arrays of longitude and latitude, its outline first."""
PLACES = 4
"""About 10 m, the resolution of Sentinel-1 and Sentinel-2."""
EARTH_RADIUS_M = 6_371_008.8
FIRST_TOLERANCE = 5e-5
LAST_TOLERANCE = 0.05
_POLYGON, _MULTIPOLYGON = 3, 6


def from_wkb(data: bytes) -> list[Patch]:
    """The polygons of a WKB Polygon or MultiPolygon (heights ignored); ValueError for anything else, or a place that is
    not on Earth."""
    patches: list[Patch] = []
    try:
        end = _read(data, 0, patches)
    except (struct.error, IndexError) as exc:
        raise ValueError("a shape is cut short") from exc
    if end != len(data):
        raise ValueError("a shape has bytes left over")
    for ring in (r for p in patches for r in p):
        if not np.isfinite(ring).all() or np.abs(ring[:, 0]).max(initial=0) > 180 or np.abs(ring[:, 1]).max(initial=0) > 90:
            raise ValueError("a shape is not on Earth")
    return [[p[0], *(hole for hole in p[1:] if len(hole) >= 4)] for p in patches if p and len(p[0]) >= 4]


def _read(data: bytes, at: int, out: list[Patch]) -> int:
    order = {0: ">", 1: "<"}.get(data[at])
    if order is None:
        raise ValueError("a shape is not WKB")
    kind, count = struct.unpack_from(f"{order}II", data, at + 1)
    at += 9
    width = 2 + (kind // 1000 in (1, 2)) + 2 * (kind // 1000 == 3)
    if kind % 1000 == _MULTIPOLYGON:
        for _ in range(count):
            at = _read(data, at, out)
        return at
    if kind % 1000 != _POLYGON:
        raise ValueError(f"a shape of type {kind} is not an area")
    rings: Patch = []
    for _ in range(count):
        (n,) = struct.unpack_from(f"{order}I", data, at)
        size = 8 * width * n
        if at + 4 + size > len(data):
            raise ValueError("a shape is cut short")
        rings.append(np.frombuffer(data, f"{order}f8", width * n, at + 4).reshape(n, width)[:, :2].astype(float))
        at += 4 + size
    out.append(rings)
    return at


def _ring_hectares(ring: np.ndarray | Ring) -> float:
    r = np.radians(np.asarray(ring, float))
    x = (r[:, 0] - r[0, 0]) * np.cos(r[:, 1].mean()) * EARTH_RADIUS_M
    y = (r[:, 1] - r[0, 1]) * EARTH_RADIUS_M
    return abs(float(np.dot(x[:-1], y[1:]) - np.dot(x[1:], y[:-1]))) / 2 / 10_000


def hectares(patch: Patch | list[Ring]) -> float:
    """A polygon's area without its holes, on a flat map true at its own latitude (within 0.5 % of EMS's own figures)."""
    return max(0.0, _ring_hectares(patch[0]) - sum(_ring_hectares(hole) for hole in patch[1:]))


def _simplified(ring: np.ndarray, tolerance: float) -> np.ndarray:
    """Douglas-Peucker on a closed ring, its first vertex kept."""
    keep = np.zeros(len(ring), bool)
    keep[[0, -1]] = True
    stack = [(0, len(ring) - 1)]
    while stack:
        first, last = stack.pop()
        if last - first < 2:
            continue
        a, d = ring[first], ring[last] - ring[first]
        p = ring[first + 1:last] - a
        length = float(d @ d)
        t = np.clip(p @ d / length, 0, 1) if length else np.zeros(len(p))
        away = np.hypot(p[:, 0] - t * d[0], p[:, 1] - t * d[1])
        far = int(away.argmax())
        if away[far] > tolerance:
            middle = first + 1 + far
            keep[middle] = True
            stack += [(first, middle), (middle, last)]
    return ring[keep]


def _closed(ring: np.ndarray) -> np.ndarray:
    return ring if np.array_equal(ring[0], ring[-1]) else np.vstack([ring, ring[:1]])


def _outline(patch: Patch) -> list[Ring] | None:
    """A polygon rounded; a hole that vanishes at that precision is filled, and None if the outline itself does."""
    rings = []
    for i, ring in enumerate(patch):
        out = od.rounded(ring.tolist(), PLACES)
        if len(out) >= 4 and _ring_hectares(out) > 0:
            rings.append(out)
        elif i == 0:
            return None
    return rings


def within_m(tolerance: float) -> int:
    """How far a mapped edge can be from its drawn outline, in metres: the tolerance and the rounding, up to the next ten."""
    metre = np.pi / 180 * EARTH_RADIUS_M
    return int(np.ceil((tolerance * metre + np.hypot(1, 1) * 10**-PLACES / 2 * metre) / 10)) * 10


def trimmed(patches: list[Patch], *, max_vertices: int, max_patches: int) -> tuple[list[list[Ring]], int]:
    """The largest patches, largest first, simplified with one tolerance raised until they fit ``max_vertices``, and how
    far an edge may have moved (``within_m``). The tolerance is looked for on outlines simplified again and again, since
    two million vertices would take minutes; what is drawn comes from the mapped outline in one pass, so its bound holds."""
    def fitted(simplified: list[Patch]) -> list[list[Ring]] | None:
        out = [o for p in simplified if (o := _outline(p))]
        return out if sum(len(r) for p in out for r in p) <= max_vertices else None

    mapped = [[_closed(r) for r in p] for p in sorted(patches, key=hectares, reverse=True)[:max_patches]]
    rough, tolerance = mapped, FIRST_TOLERANCE
    while tolerance <= LAST_TOLERANCE:
        rough = [[_simplified(r, tolerance) for r in p] for p in rough]
        if fitted(rough) is not None and (out := fitted([[_simplified(r, tolerance) for r in p] for p in mapped])) is not None:
            return out, within_m(tolerance)
        tolerance *= 1.25
    return [], 0


def bounds(polygons: list[list[Ring]]) -> tuple[float, float, float, float]:
    """West, south, east, north."""
    points = np.array([p for rings in polygons for p in rings[0]])
    (west, south), (east, north) = points.min(axis=0), points.max(axis=0)
    return float(west), float(south), float(east), float(north)


def inside(rings: list[Ring]) -> list[float]:
    """A place inside a polygon, for its mark: the middle of its widest crossing at half its height (a vertex mean can
    fall outside a bent river's outline)."""
    ys = [p[1] for p in rings[0]]
    y = (min(ys) + max(ys)) / 2 + 1e-7
    xs = sorted(a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0])
                for ring in rings for a, b in pairwise(ring) if (a[1] > y) != (b[1] > y))
    spans = [(right - left, (left + right) / 2) for left, right in zip(xs[::2], xs[1::2], strict=False)]
    x = max(spans)[1] if spans else rings[0][0][0]
    return [round(x, PLACES), round(y, PLACES)]
