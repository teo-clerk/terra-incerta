"""The rules every feed job applies to outside data (fusion phase 4, docs/plans/2026-11-fusion-phase4.md): each answer
is capped in bytes before it is parsed; text is cleaned and cut; links are kept only if https; coordinates and times
are checked; polygons are rounded to about 100 m and simplified until they fit; and each feed runs alone, so a failure
(an error, a 429, a malformed answer) keeps its last good file and stops nothing else."""

from __future__ import annotations

import logging
import math
import re
import time
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

import httpx

from eoatlas.feeds.envelope import MAX_TEXT, validate
from eoatlas.naturalearth import write_json_atomic

USER_AGENT = "eoatlas-feeds/0.1"
"""Generic: no name, address or contact detail of anyone."""
TIMEOUT_S = 60.0
"""httpx's timeout is per read: a source trickling bytes could hold a run for its whole job; DEADLINE_S bounds the answer."""
DEADLINE_S = 180.0
YEAR = timedelta(days=366)
PLACES = 3
"""Three decimals of a degree: about 100 m, finer than any perimeter or cone is known."""
_CONTROL = re.compile("[\x00-\x1f\x7f-\x9f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]")
"""Control characters, and the invisible and direction-changing ones that could make a name read as another."""
_ID = re.compile(r"^[A-Za-z0-9_.:-]{1,64}\Z")
"""The ids a page's link may carry (web/src/globe/selection.ts, FAMILY_ID)."""
_SPACES = re.compile(r"\s+")
_CONTENT_RANGE = re.compile(r"bytes (\d{1,15})-(\d{1,15})/(\d{1,15}|\*)")
log = logging.getLogger("eoatlas.feeds")

__all__ = [
    "MAX_TEXT",
    "USER_AGENT",
    "NotTheRange",
    "TooLarge",
    "TooSlow",
    "epoch_ms_instant",
    "fetch_capped",
    "https_link",
    "iso_instant",
    "lat_lon",
    "make_client",
    "rounded",
    "run_feed",
    "safe_id",
    "simplified",
    "simplified_polygons",
    "text",
    "within_a_year",
]


class TooLarge(ValueError):
    """An answer longer than its cap, refused before it is parsed."""


class NotTheRange(ValueError):
    """An answer to a range request that is not that range (a whole file, or bytes from elsewhere), refused unread."""


class TooSlow(httpx.ReadTimeout):
    """An answer still arriving after DEADLINE_S, refused as a timeout."""


def make_client(**kwargs: Any) -> httpx.Client:
    return httpx.Client(timeout=TIMEOUT_S, headers={"User-Agent": USER_AGENT}, follow_redirects=False, **kwargs)


def fetch_capped(client: httpx.Client, url: str, *, max_bytes: int, params: dict[str, Any] | None = None,
                 deadline_s: float = DEADLINE_S, headers: dict[str, str] | None = None,
                 expect_range: tuple[int, int] | None = None) -> bytes:
    """The answer's bytes, read in pieces and refused past ``max_bytes`` or ``deadline_s``; a refusal (4xx, 5xx) raises.
    ``headers`` adds to the client's. With ``expect_range`` (first, last), the range asked for is sent, and anything
    but a 206 whose Content-Range is that range is refused before its body is read."""
    stop = time.monotonic() + deadline_s
    if expect_range is not None:
        headers = {**(headers or {}), "Range": f"bytes={expect_range[0]}-{expect_range[1]}"}
    with client.stream("GET", url, params=params, headers=headers) as response:
        response.raise_for_status()
        if expect_range is not None:
            _check_range(url, response, expect_range)
        declared = response.headers.get("content-length")
        if declared and declared.isdigit() and int(declared) > max_bytes:
            raise TooLarge(f"{url} declares {declared} bytes, more than {max_bytes}")
        body = bytearray()
        for piece in response.iter_bytes():
            body.extend(piece)
            if len(body) > max_bytes:
                raise TooLarge(f"{url} answered more than {max_bytes} bytes")
            if time.monotonic() > stop:
                raise TooSlow(f"{url} was still answering after {deadline_s:.0f} s")
    return bytes(body)


def _check_range(url: str, response: httpx.Response, expect: tuple[int, int]) -> None:
    if response.status_code != 206:
        raise NotTheRange(f"{url} answered {response.status_code} to a range request, not 206")
    said = response.headers.get("content-range", "")
    match = _CONTENT_RANGE.fullmatch(said)
    if not match or (int(match[1]), int(match[2])) != expect:
        raise NotTheRange(f"{url} sent {said or 'no Content-Range'!s}, not bytes {expect[0]}-{expect[1]}")


def text(value: object, max_len: int = MAX_TEXT) -> str | None:
    """Words with control characters dropped and runs of space made one, cut to ``max_len``; None if nothing is left."""
    if not isinstance(value, str):
        return None
    clean = _SPACES.sub(" ", _CONTROL.sub(" ", value)).strip()[:max_len].strip()
    return clean or None


def https_link(value: object) -> str | None:
    """An https link with a host and no credentials, at most MAX_TEXT long; anything else is dropped."""
    if not isinstance(value, str) or len(value) > MAX_TEXT or _CONTROL.search(value):
        return None
    try:
        parts = urlsplit(value)
    except ValueError:
        return None
    if parts.scheme != "https" or not parts.hostname or parts.username or parts.password:
        return None
    return value


def _number(value: object) -> float | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, int | float):
        return float(value)
    if isinstance(value, str):
        try:
            return float(value)
        except ValueError:
            return None
    return None


def lat_lon(lat: object, lon: object) -> tuple[float, float] | None:
    """A place on Earth, or None."""
    la, lo = _number(lat), _number(lon)
    if la is None or lo is None or not (math.isfinite(la) and math.isfinite(lo)):
        return None
    if not (-90 <= la <= 90 and -180 <= lo <= 180):
        return None
    return la, lo


def safe_id(value: object) -> str | None:
    """An id that a link can carry unchanged; anything else is not an id."""
    return value if isinstance(value, str) and _ID.match(value) else None


def within_a_year(t: datetime, now: datetime) -> bool:
    return abs(t - now) <= YEAR


def iso_instant(value: object, *, now: datetime) -> datetime | None:
    """An ISO 8601 time that says its zone, within a year of the run; a time without a zone is not guessed."""
    if not isinstance(value, str) or len(value) > 40:
        return None
    try:
        t = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    if t.tzinfo is None:
        return None
    t = t.astimezone(UTC)
    return t if within_a_year(t, now) else None


def epoch_ms_instant(value: object, *, now: datetime) -> datetime | None:
    """Milliseconds since 1970 (ArcGIS's dates), within a year of the run."""
    if isinstance(value, bool) or not isinstance(value, int | float) or not math.isfinite(value):
        return None
    try:
        t = datetime.fromtimestamp(value / 1000, UTC)
    except (OverflowError, OSError, ValueError):
        return None
    return t if within_a_year(t, now) else None


Coords = list[list[float]]


def rounded(coords: Coords, places: int = PLACES) -> Coords:
    """Vertices rounded to ``places`` decimals, a vertex equal to the one before it dropped."""
    out: Coords = []
    for x, y in coords:
        p = [round(float(x), places), round(float(y), places)]
        if not out or out[-1] != p:
            out.append(p)
    return out


def _distance(p: list[float], a: list[float], b: list[float]) -> float:
    """From ``p`` to the segment ``a``-``b`` (a point when they are one), in degrees: enough to choose what to keep."""
    dx, dy = b[0] - a[0], b[1] - a[1]
    if dx == 0 and dy == 0:
        return math.hypot(p[0] - a[0], p[1] - a[1])
    t = max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)))
    return math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)


def _douglas_peucker(coords: Coords, tolerance: float) -> Coords:
    keep = [False] * len(coords)
    keep[0] = keep[-1] = True
    stack = [(0, len(coords) - 1)]
    while stack:
        first, last = stack.pop()
        far, index = 0.0, -1
        for i in range(first + 1, last):
            d = _distance(coords[i], coords[first], coords[last])
            if d > far:
                far, index = d, i
        if index >= 0 and far > tolerance:
            keep[index] = True
            stack.extend(((first, index), (index, last)))
    return [p for p, k in zip(coords, keep, strict=True) if k]


def simplified(coords: Coords, max_vertices: int) -> Coords | None:
    """A line or a closed ring with at most ``max_vertices`` vertices, its ends kept; None if a vertex is off the Earth
    or the shape cannot be made that small without losing its shape (a ring of fewer than four vertices)."""
    if not all(len(p) >= 2 and lat_lon(p[1], p[0]) for p in coords):
        return None
    ring = len(coords) >= 4 and coords[0] == coords[-1]
    tolerance = 1e-4
    out = coords
    while len(out) > max_vertices:
        if tolerance > 1.0:
            return None
        out = _douglas_peucker(coords, tolerance)
        tolerance *= 2
    if ring and len(out) < 4:
        return None
    return out


def _closed(ring: Coords) -> Coords:
    """A ring ending where it starts, as the page requires (GeoJSON rings should, but an answer may not)."""
    return ring if not ring or ring[0] == ring[-1] else [*ring, ring[0]]


def simplified_polygons(polygons: list[list[Coords]], max_vertices: int) -> list[list[Coords]] | None:
    """Polygons (each a list of rings, the first its outline) with at most ``max_vertices`` vertices in all: every ring
    closed, then simplified with one tolerance, raised until they fit; a ring that falls below four vertices is dropped
    (a polygon whose outline does), and None if nothing is left or a vertex is off the Earth."""
    if not all(len(p) >= 2 and lat_lon(p[1], p[0]) for rings in polygons for ring in rings for p in ring):
        return None
    polygons = [[_closed(ring) for ring in rings] for rings in polygons]
    tolerance = 0.0
    while True:
        out: list[list[Coords]] = []
        for rings in polygons:
            kept = [r for ring in rings if len(r := (_douglas_peucker(ring, tolerance) if tolerance else ring)) >= 4]
            if kept and kept[0][0] == rings[0][0]:
                out.append(kept)
        if sum(len(r) for rings in out for r in rings) <= max_vertices:
            return out or None
        if tolerance > 1.0:
            return None
        tolerance = tolerance * 2 if tolerance else 1e-4


def check_ids(records: object) -> None:
    """Raises ValueError on a repeated id: the page refuses such a file whole (each id becomes a Cesium entity), so it
    is never written and the last file stays. Records are a list of objects with "id", or columns with an "id" list."""
    ids = records.get("id") if isinstance(records, dict) else [r.get("id") for r in records if isinstance(r, dict)] if isinstance(records, list) else None
    if isinstance(ids, list) and len(set(map(str, ids))) != len(ids):
        raise ValueError("the records repeat an id")


def run_feed(feed: str, build: Callable[[], dict[str, Any]], out: Path) -> bool:
    """Builds one feed and writes ``<out>/<feed>.json``; any failure is logged and leaves the last file untouched."""
    try:
        data = build()
        validate(data, feed)
        check_ids(data["records"])
    except Exception as exc:  # one feed's failure, whatever it is, must not stop the others or the deploy
        log.warning("%s: not refreshed (%s: %s); keeping the last file", feed, type(exc).__name__, exc)
        return False
    write_json_atomic(out / f"{feed}.json", data)
    return True
