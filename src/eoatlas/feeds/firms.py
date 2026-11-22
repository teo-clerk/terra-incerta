# Ported from God's Eye View 0.3.0 (MIT, © 2026 Bilawal Sidhu): src/data/firmsCsv.js, src/data/firmsAdapt.js
# Changes: Python, in the feed job; the keyless 24-hour files instead of the keyed area API (no key anywhere); the
# confidence used to leave low detections out rather than kept as a 0-1 weight; detections joined into fires here
# (God's Eye View bins 1-2° cells for a heat map in the page).
"""The fires feed (fusion phase 4, stage 3): NASA FIRMS's active-fire detections of the last 24 hours from VIIRS on
NOAA-20 and NOAA-21 and from MODIS, three keyless files, one request each. A detection is a 375 m (VIIRS) or 1 km
(MODIS) pixel hotter than its surroundings. Low-confidence ones are left out; the rest are joined into fires where
their 0.05° cells touch, and a burning area wider than 30 km is split into 0.25° pieces that say how wide the whole is
(November's savanna burning chains cells over 200 km). Each file stands alone: one that fails makes the feed partial."""

from __future__ import annotations

import csv
import io
import logging
import math
import re
from collections import defaultdict
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any, NamedTuple

import httpx

from eoatlas.feeds import outside as od
from eoatlas.feeds.envelope import envelope, instant

NOAA_20, NOAA_21, TERRA, AQUA = 1, 2, 4, 8
"""Each satellite's bit in a fire's ``sats``."""
_SATELLITES = {"N20": NOAA_20, "N21": NOAA_21, "T": TERRA, "A": AQUA, "Terra": TERRA, "Aqua": AQUA}


class Source(NamedTuple):
    name: str
    url: str
    satellite: int
    """The bit for a row whose satellite column is missing or unknown (0: not known)."""


_BASE = "https://firms.modaps.eosdis.nasa.gov/data/active_fire"
SOURCES = (
    Source("VIIRS on NOAA-20", f"{_BASE}/noaa-20-viirs-c2/csv/J1_VIIRS_C2_Global_24h.csv", NOAA_20),
    Source("VIIRS on NOAA-21", f"{_BASE}/noaa-21-viirs-c2/csv/J2_VIIRS_C2_Global_24h.csv", NOAA_21),
    Source("MODIS on Terra and Aqua", f"{_BASE}/modis-c6.1/csv/MODIS_C6_1_Global_24h.csv", 0),
)
MAX_BYTES = 40_000_000
"""A 24-hour file is 1-6 MB today and larger in a heavy season."""
WINDOW = timedelta(hours=24)
SKEW = timedelta(hours=2)
"""A detection up to this far after the run is kept (the satellites' clocks against the runner's)."""
GRID_DEG = 0.05
"""About 5.5 km: cells of this size that touch, corners included, are one fire."""
BLOCK_CELLS = 5
"""A wide burning area is split into blocks of 5 × 5 cells (0.25°)."""
MAX_FIRE_KM = 30.0
MAX_FIRES = 20_000
KM_PER_DEG = 111.195
_REQUIRED = ("latitude", "longitude", "acq_date", "acq_time", "confidence", "frp")
_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}\Z")
_TIME = re.compile(r"^\d{1,4}\Z")
_KEPT_WORDS = frozenset({"nominal", "n", "high", "h"})
MODIS_LOW_BELOW = 30
"""MODIS's confidence is a percentage; FIRMS calls under 30 low."""
_N_LON = round(360 / GRID_DEG)
_N_LAT = round(180 / GRID_DEG)
COLUMNS = ("id", "lat", "lon", "span_km", "area_km", "n", "frp_max", "frp_sum", "first", "last", "sats", "night")
log = logging.getLogger("eoatlas.feeds")


class Detection(NamedTuple):
    lat: float
    lon: float
    frp: float
    """Fire radiative power, MW."""
    at: datetime
    satellite: int
    night: bool


@dataclass(frozen=True)
class Fire:
    id: str
    lat: float
    lon: float
    span_km: float
    """The detections' extent, its larger side."""
    area_km: int
    """For a piece of a wider burning area, that area's larger side; 0 for a fire on its own."""
    detections: int
    frp_max: float
    frp_sum: float
    first: datetime
    last: datetime
    satellites: int
    night: int


def acquired(date: str, time: str) -> datetime | None:
    """FIRMS's acq_date ("YYYY-MM-DD") and unpadded acq_time ("45" is 00:45 UTC) as an instant; None if impossible."""
    if not _DATE.match(date) or not _TIME.match(time):
        return None
    hhmm = time.zfill(4)
    try:
        return datetime(int(date[:4]), int(date[5:7]), int(date[8:]), int(hhmm[:2]), int(hhmm[2:]), tzinfo=UTC)
    except ValueError:
        return None


def _kept(confidence: str) -> bool:
    c = confidence.strip().lower()
    return int(c) >= MODIS_LOW_BELOW if c.isascii() and c.isdigit() else c in _KEPT_WORDS


def _frp(value: str) -> float:
    try:
        v = float(value)
    except ValueError:
        return 0.0
    return v if math.isfinite(v) and v >= 0 else 0.0


def parse(text: str, *, now: datetime, default: int = 0) -> list[Detection]:
    """The detections of one file within [now − 24 h, now + 2 h] and not of low confidence; an answer that is not a
    FIRMS CSV (an error page, a key message) raises ValueError, so it is told apart from a day without fires."""
    body = text.lstrip("\ufeff \t\r\n")
    reader = csv.reader(io.StringIO(body))
    header = [h.strip().lower() for h in next(reader, [])]
    if not body or body[0] == "<" or not all(f in header for f in _REQUIRED):
        raise ValueError("the answer is not a FIRMS active-fire CSV")
    col = {name: i for i, name in enumerate(header)}
    sat, dn = col.get("satellite"), col.get("daynight")
    oldest, newest = now - WINDOW, now + SKEW
    out: list[Detection] = []
    rows = iter(reader)
    while True:
        try:
            row = next(rows)
        except StopIteration:
            break
        except csv.Error:  # one row too long or malformed: that row, not the file
            continue
        if len(row) < len(header) or not _kept(row[col["confidence"]]):
            continue
        lat_text, lon_text = row[col["latitude"]].strip(), row[col["longitude"]].strip()
        place = od.lat_lon(float(lat_text), float(lon_text)) if lat_text and lon_text and _is_number(lat_text, lon_text) else None
        at = acquired(row[col["acq_date"]].strip(), row[col["acq_time"]].strip())
        if place is None or at is None or not (oldest <= at <= newest):
            continue
        satellite = _SATELLITES.get(row[sat].strip(), default) if sat is not None else default
        night = dn is not None and row[dn].strip().upper() == "N"
        out.append(Detection(place[0], place[1], _frp(row[col["frp"]]), at, satellite, night))
    return out


def _is_number(*values: str) -> bool:
    try:
        return all(math.isfinite(float(v)) for v in values)
    except ValueError:
        return False


Cell = tuple[int, int]


def _cell(d: Detection) -> Cell:
    return math.floor(d.lat / GRID_DEG), math.floor(d.lon / GRID_DEG) % _N_LON


def _groups(cells: Iterable[Cell]) -> list[list[Cell]]:
    """Cells that touch (corners included, across the date line too), each group once."""
    left, out = set(cells), []
    while left:
        stack = [left.pop()]
        group = []
        while stack:
            y, x = stack.pop()
            group.append((y, x))
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    n = (y + dy, (x + dx) % _N_LON)
                    if n in left:
                        left.remove(n)
                        stack.append(n)
        out.append(group)
    return out


def _unwrapped(lons: list[float]) -> list[float]:
    """Longitudes within 180° of the first, so a fire across the date line has one centre and a true extent."""
    ref = lons[0]
    return [lo + 360 if lo - ref < -180 else lo - 360 if lo - ref > 180 else lo for lo in lons]


def _extent_km(dets: list[Detection]) -> float:
    lats = [d.lat for d in dets]
    lons = _unwrapped([d.lon for d in dets])
    mid = math.radians((max(lats) + min(lats)) / 2)
    return max((max(lats) - min(lats)) * KM_PER_DEG, (max(lons) - min(lons)) * KM_PER_DEG * math.cos(mid))


def _fire(cells: list[Cell], by_cell: Mapping[Cell, list[Detection]], area_km: int) -> Fire:
    dets = [d for c in cells for d in by_cell[c]]
    y, x = min(cells)
    lons = _unwrapped([d.lon for d in dets])
    lon = sum(lons) / len(lons)
    lon = lon - 360 if lon > 180 else lon + 360 if lon < -180 else lon
    return Fire(
        id=f"f{(y + _N_LAT // 2) * _N_LON + x}",
        lat=round(sum(d.lat for d in dets) / len(dets), 3), lon=round(lon, 3),
        span_km=round(_extent_km(dets), 1), area_km=area_km, detections=len(dets),
        frp_max=round(max(d.frp for d in dets), 1), frp_sum=round(sum(d.frp for d in dets), 1),
        first=min(d.at for d in dets), last=max(d.at for d in dets),
        satellites=_bits(d.satellite for d in dets), night=sum(1 for d in dets if d.night),
    )


def _bits(values: Iterable[int]) -> int:
    out = 0
    for v in values:
        out |= v
    return out


def join(detections: Iterable[Detection]) -> list[Fire]:
    """Fires, strongest first: touching cells joined; a group wider than MAX_FIRE_KM split by 0.25° block."""
    by_cell: dict[Cell, list[Detection]] = defaultdict(list)
    for d in detections:
        by_cell[_cell(d)].append(d)
    fires: list[Fire] = []
    for group in _groups(by_cell):
        width = _extent_km([d for c in group for d in by_cell[c]])
        if width <= MAX_FIRE_KM:
            fires.append(_fire(group, by_cell, 0))
            continue
        blocks: dict[Cell, list[Cell]] = defaultdict(list)
        for y, x in group:
            blocks[(y // BLOCK_CELLS, x // BLOCK_CELLS)].append((y, x))
        fires.extend(_fire(piece, by_cell, round(width)) for cells in blocks.values() for piece in _groups(cells))
    return sorted(fires, key=lambda f: (-f.frp_sum, f.id))


def fetch(client: httpx.Client) -> dict[str, bytes | None]:
    """Each file once; one that is refused, too large or unreachable is None (the feed is then partial)."""
    answers: dict[str, bytes | None] = {}
    for source in SOURCES:
        try:
            answers[source.name] = od.fetch_capped(client, source.url, max_bytes=MAX_BYTES)
        except (httpx.HTTPError, od.TooLarge) as exc:
            log.warning("fires: %s not answered (%s); the feed is partial", source.name, exc)
            answers[source.name] = None
    return answers


def _minutes(t: datetime, base: datetime) -> int:
    return round((t - base).total_seconds() / 60)


def _records(fires: list[Fire], detections: int) -> dict[str, Any]:
    kept = fires[:MAX_FIRES]
    base = min((f.first for f in kept), default=None)
    cols: dict[str, list[Any]] = {k: [] for k in COLUMNS}
    for f in kept:
        row = (f.id, f.lat, f.lon, f.span_km, f.area_km, f.detections, f.frp_max, f.frp_sum,
               _minutes(f.first, base) if base else 0, _minutes(f.last, base) if base else 0, f.satellites, f.night)
        for key, value in zip(COLUMNS, row, strict=True):
            cols[key].append(value)
    return {"base": instant(base) if base else None, "grid_deg": GRID_DEG, "detections": detections, "fires": len(fires), **cols}


def build(answers: Mapping[str, bytes | None], *, now: datetime) -> dict[str, Any]:
    detections: list[Detection] = []
    missing: list[str] = []
    for source in SOURCES:
        body = answers.get(source.name)
        if body is None:
            missing.append(source.name)
            continue
        try:
            detections.extend(parse(body.decode("utf-8", errors="replace"), now=now, default=source.satellite))
        except ValueError as exc:
            log.warning("fires: %s refused (%s); the feed is partial", source.name, exc)
            missing.append(source.name)
    if len(missing) == len(SOURCES):
        raise ValueError("no FIRMS file was answered")
    if not detections:
        # The Earth always has fires burning: none in 24 hours means stale or empty files, not a quiet planet.
        raise ValueError("no detection in the last 24 hours in any FIRMS file; the files look stale")
    fires = join(detections)
    newest = max((d.at for d in detections), default=now)
    return envelope(
        "fires", version=1, true_at=newest, generated=now,
        source="NASA FIRMS active fires, the last 24 hours: VIIRS on NOAA-20 and NOAA-21, MODIS (firms.modaps.eosdis.nasa.gov)",
        licence="NASA supports full and open sharing of data; FIRMS is acknowledged as asked",
        attribution="Active fire data: NASA FIRMS (LANCE, ESDIS)",
        records=_records(fires, len(detections)), partial=missing,
    )
