"""The GDACS cyclones feed (fusion phase 4, stage 4): the world's current tropical cyclones from GDACS (the UN and
European Commission's Global Disaster Alert and Coordination System), each with its track, forecast and uncertainty
cone. GDACS's robots.txt asks for one request a minute and visits between 04:00 and 06:45 UTC only, so the job runs
once a day in that window, pauses a minute between requests and refuses to ask outside it. GDACS's alerts are
automatic and not reviewed by people; the feed says so. New code (God's Eye View has no GDACS parser)."""

from __future__ import annotations

import json
import logging
import re
import time
from collections.abc import Callable, Mapping
from datetime import UTC, datetime, timedelta
from itertools import pairwise
from typing import Any, NamedTuple

import httpx

from eoatlas.feeds import outside as od
from eoatlas.feeds.envelope import envelope, instant

EVENTS_URL = "https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH"
GEOMETRY_URL = "https://www.gdacs.org/gdacsapi/api/polygons/getgeometry"
REPORT = "https://www.gdacs.org/report.aspx?eventid={eventid}&episodeid={episodeid}&eventtype=TC"
WINDOW_FROM = (4, 0)
WINDOW_TO = (6, 45)
PAUSE_S = 60.0
MAX_BYTES = 1_000_000
MAX_CYCLONES = 8
MAX_POINTS = 80
MAX_CONE_VERTICES = 400
PLACES = 2
"""About a kilometre: GDACS's own positions are given to a tenth of a degree."""
LOOKBACK = timedelta(days=30)
_NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 '-]{0,39}\Z")
_CLASS = re.compile(r"^[A-Z0-9]{1,6}\Z")
_KEY = re.compile(r"^\d{8}\Z")
_LOCAL = re.compile(r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\Z")
_ALERTS = {"red": 3, "orange": 2, "green": 1}
log = logging.getLogger("eoatlas.feeds")


class OutsideWindow(RuntimeError):
    """GDACS asks not to be visited at this hour."""


def in_window(t: datetime) -> bool:
    hm = (t.astimezone(UTC).hour, t.astimezone(UTC).minute)
    return WINDOW_FROM <= hm < WINDOW_TO


class Event(NamedTuple):
    eventid: int
    episodeid: int
    name: str
    title: str | None
    alert: str | None
    countries: str | None
    agency: str | None
    lat: float
    lon: float
    max_wind_kmh: int | None
    severity: str | None


class Geometry(NamedTuple):
    issued: datetime
    track: list[dict[str, Any]]
    forecast: list[dict[str, Any]]
    cone: list[list[list[list[float]]]] | None
    cone_unread: bool = False
    """GDACS offered a cone that could not be read (as opposed to publishing none)."""


def _utc(value: object, now: datetime) -> datetime | None:
    """GDACS's times carry no zone and are UTC."""
    if isinstance(value, str) and _LOCAL.match(value):
        value = value + "+00:00"
    return od.iso_instant(value, now=now)


def _count(value: object, low: int) -> int | None:
    return value if isinstance(value, int) and not isinstance(value, bool) and value >= low else None


def _event(feature: object, now: datetime) -> Event | None:
    if not isinstance(feature, dict) or not isinstance(feature.get("properties"), dict):
        return None
    p = feature["properties"]
    eventid, episodeid = _count(p.get("eventid"), 1), _count(p.get("episodeid"), 0)
    name = p.get("eventname")
    geometry = feature.get("geometry")
    coords = geometry.get("coordinates") if isinstance(geometry, dict) and geometry.get("type") == "Point" else None
    place = od.lat_lon(coords[1], coords[0]) if isinstance(coords, list) and len(coords) >= 2 else None
    if (p.get("eventtype") != "TC" or str(p.get("iscurrent")).lower() != "true" or eventid is None or episodeid is None
            or not isinstance(name, str) or not _NAME.match(name) or place is None):
        return None
    severity = p.get("severitydata") if isinstance(p.get("severitydata"), dict) else {}
    wind = severity.get("severity")
    unit_kmh = severity.get("severityunit") == "km/h"
    alert = str(p.get("alertlevel", "")).lower()
    return Event(
        eventid=eventid, episodeid=episodeid, name=name, title=od.text(p.get("name"), 120),
        alert=alert if alert in _ALERTS else None, countries=od.text(p.get("country"), 200), agency=od.text(p.get("source"), 20),
        lat=place[0], lon=place[1],
        max_wind_kmh=round(wind) if unit_kmh and isinstance(wind, int | float) and not isinstance(wind, bool) and 0 < round(wind) < 500 else None,
        severity=od.text(severity.get("severitytext"), 200),
    )


def current_events(payload: object, *, now: datetime) -> list[Event]:
    """The current cyclones, the most alarming first, at most MAX_CYCLONES; refuses an answer that is not a list."""
    features = payload.get("features") if isinstance(payload, dict) else None
    if not isinstance(features, list):
        raise ValueError("the GDACS answer is not a feature collection")
    rows = {e.eventid: e for f in features if (e := _event(f, now)) is not None}
    ranked = sorted(rows.values(), key=lambda e: (-_ALERTS.get(e.alert or "", 0), -(e.max_wind_kmh or 0), e.eventid))
    return ranked[:MAX_CYCLONES]


def _key_time(key: str, issued: datetime) -> datetime | None:
    """A point's "MMDDHHMM" in the year that puts it nearest the forecast's issue (a track can cross New Year)."""
    if not _KEY.match(key):
        return None
    for year in (issued.year, issued.year - 1, issued.year + 1):
        try:
            t = datetime(year, int(key[:2]), int(key[2:4]), int(key[4:6]), int(key[6:]), tzinfo=UTC)
        except ValueError:
            return None
        if abs(t - issued) < timedelta(days=183):
            return t
    return None


def _indexed(features: list[Any], prefix: str) -> dict[int, dict[str, Any]]:
    out: dict[int, dict[str, Any]] = {}
    for f in features:
        cls = f.get("properties", {}).get("Class") if isinstance(f, dict) and isinstance(f.get("properties"), dict) else None
        if isinstance(cls, str) and cls.startswith(prefix) and cls[len(prefix):].isdigit():
            out[int(cls[len(prefix):])] = f
    return out


def _cone(features: list[Any]) -> list[list[list[list[float]]]] | None:
    for f in features:
        props = f.get("properties") if isinstance(f, dict) else None
        if not isinstance(props, dict) or props.get("Class") != "Poly_Cones" or not isinstance(f.get("geometry"), dict):
            continue
        g = f["geometry"]
        polygons = [g.get("coordinates")] if g.get("type") == "Polygon" else g.get("coordinates") if g.get("type") == "MultiPolygon" else None
        if not isinstance(polygons, list):
            return None
        try:
            rounded = [[od.rounded([[float(p[0]), float(p[1])] for p in ring], PLACES) for ring in rings] for rings in polygons]
        except (TypeError, ValueError, IndexError):
            return None
        return od.simplified_polygons(rounded, MAX_CONE_VERTICES)
    return None


_NEAR_DEG = 0.06
"""A track segment starts or ends at a timed point when within this of the point's circle centre."""


def _centre(feature: dict[str, Any]) -> tuple[float, float] | None:
    """The centre of a point's wind circle (GDACS times each track point by one): its vertices' mean, as (lat, lon)."""
    g = feature.get("geometry")
    rings = g.get("coordinates") if isinstance(g, dict) and g.get("type") == "Polygon" else None
    ring = rings[0] if isinstance(rings, list) and rings else None
    if not isinstance(ring, list) or len(ring) < 4 or not all(isinstance(p, list) and len(p) >= 2 for p in ring):
        return None
    pts = ring[:-1]
    try:
        return od.lat_lon(sum(float(p[1]) for p in pts) / len(pts), sum(float(p[0]) for p in pts) / len(pts))
    except (TypeError, ValueError):
        return None


def _ends(segment: dict[str, Any]) -> tuple[list[float], list[float]] | None:
    c = segment.get("geometry", {}).get("coordinates") if isinstance(segment.get("geometry"), dict) else None
    if not isinstance(c, list) or len(c) < 2 or not all(isinstance(p, list) and len(p) >= 2 for p in (c[0], c[-1])):
        return None
    return c[0], c[-1]


def _at(place: tuple[float, float], vertex: list[float]) -> bool:
    return abs(place[0] - vertex[1]) < _NEAR_DEG and abs(place[1] - vertex[0]) < _NEAR_DEG


def read_geometry(payload: object, *, now: datetime) -> Geometry | None:
    """The track (points up to the forecast's issue), the forecast (points after it) and the cone; None unless the
    parts agree. Points are read in their numbered order and must be in time order too (None otherwise); GDACS numbers
    its segments by class, not along the path, and its per-segment forecast flags are not always set, so each point's
    segment is found by position and the times decide which points are forecast."""
    features = payload.get("features") if isinstance(payload, dict) else None
    if not isinstance(features, list):
        return None
    segments, points = _indexed(features, "Line_Line_"), _indexed(features, "Point_Polygon_Point_")
    n = len(points)
    if n < 2 or n > MAX_POINTS or sorted(points) != list(range(n)) or len(segments) != n - 1:
        return None
    issued = _utc(segments[min(segments)]["properties"].get("polygondate"), now)
    ends = [e for seg in segments.values() if (e := _ends(seg)) is not None]
    if issued is None or len(ends) != len(segments):
        return None
    labels = [str(seg["properties"].get("polygonlabel", "")) for seg in segments.values()]
    rows = []
    for i in range(n):
        centre = _centre(points[i])
        t = _key_time(str(points[i]["properties"].get("key", "")), issued)
        if centre is None or t is None:
            return None
        starting = next((k for k, (a, _) in enumerate(ends) if _at(centre, a)), None)
        ending = next((k for k, (_, b) in enumerate(ends) if _at(centre, b)), None)
        k = starting if starting is not None else ending
        if k is None:
            return None  # a timed point on no segment: the parts do not belong together
        vertex = ends[k][0] if starting is not None else ends[k][1]
        rows.append((t, {"at": instant(t), "lon": round(float(vertex[0]), PLACES), "lat": round(float(vertex[1]), PLACES),
                         "class": labels[k] if _CLASS.match(labels[k]) else None}))
    if any(a[0] >= b[0] for a, b in pairwise(rows)):
        return None
    cone = _cone(features)
    offered = any(isinstance(f, dict) and isinstance(f.get("properties"), dict) and f["properties"].get("Class") == "Poly_Cones"
                  for f in features)
    return Geometry(issued=issued, track=[r for t, r in rows if t <= issued], forecast=[r for t, r in rows if t > issued],
                    cone=cone, cone_unread=offered and cone is None)


def fetch(client: httpx.Client, *, now: datetime, sleep: Callable[[float], None] = time.sleep) -> tuple[bytes, dict[int, bytes | None]]:
    """The event list, then each current cyclone's geometry a minute apart, while GDACS's visiting hours last."""
    if not in_window(now):
        raise OutsideWindow("GDACS asks to be visited only between 04:00 and 06:45 UTC")
    params = {"eventlist": "TC", "alertlevel": "Green;Orange;Red",
              "fromDate": (now - LOOKBACK).date().isoformat(), "toDate": now.date().isoformat()}
    listing = od.fetch_capped(client, EVENTS_URL, max_bytes=MAX_BYTES, params=params)
    geoms: dict[int, bytes | None] = {}
    for i, e in enumerate(current_events(json.loads(listing), now=now)):
        if not in_window(now + timedelta(seconds=PAUSE_S * (i + 1))):
            log.warning("cyclones-gdacs: GDACS's visiting hours end before %s's geometry; left out", e.name)
            geoms[e.eventid] = None
            continue
        sleep(PAUSE_S)
        try:
            geoms[e.eventid] = od.fetch_capped(client, GEOMETRY_URL, max_bytes=MAX_BYTES,
                                               params={"eventtype": "TC", "eventid": e.eventid, "episodeid": e.episodeid})
        except (httpx.HTTPError, od.TooLarge) as exc:
            log.warning("cyclones-gdacs: %s's geometry not answered (%s)", e.name, exc)
            geoms[e.eventid] = None
    return listing, geoms


def _geometry_of(body: bytes | None, now: datetime) -> Geometry | None:
    if body is None:
        return None
    try:
        return read_geometry(json.loads(body), now=now)
    except (ValueError, TypeError, IndexError, AttributeError, KeyError):  # one storm's odd geometry, not the feed
        return None


def build(listing: bytes, geoms: Mapping[int, bytes | None], *, now: datetime) -> dict[str, Any]:
    records, missing = [], []
    for e in current_events(json.loads(listing), now=now):
        g = _geometry_of(geoms.get(e.eventid), now)
        if g is None:
            missing.append(f"the track and cone of {e.name}")
        elif g.cone_unread:
            missing.append(f"the cone of {e.name} (offered, but not readable)")
        records.append({
            "id": f"gdacs-{e.eventid}", "name": e.name, "title": e.title, "alert": e.alert, "countries": e.countries,
            "agency": e.agency, "lat": round(e.lat, PLACES), "lon": round(e.lon, PLACES), "max_wind_kmh": e.max_wind_kmh,
            "severity": e.severity, "issued": instant(g.issued) if g else None,
            "track": g.track if g else [], "forecast": g.forecast if g else [], "cone": g.cone if g else None,
            "report": REPORT.format(eventid=e.eventid, episodeid=e.episodeid),
        })
    issued = [datetime.fromisoformat(r["issued"].replace("Z", "+00:00")) for r in records if r["issued"]]
    return envelope(
        "cyclones-gdacs", version=1, true_at=max(issued, default=now), generated=now,
        source="GDACS tropical cyclone events and geometry (www.gdacs.org), asked once a day in its visiting hours",
        licence="GDACS terms of use: free, attribution required, provided as is and not a substitute for official warnings",
        attribution="Tropical cyclone alerts and tracks: GDACS (UN OCHA, UNOSAT, European Commission JRC and ECHO); automatic, not reviewed by people",
        records=records, partial=missing,
    )
