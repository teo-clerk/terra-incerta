# Ported from God's Eye View 0.3.0 (MIT, © 2026 Bilawal Sidhu): server/providers/cyclones.js
# Changes: Python, in the feed job; a malformed or stale storm is left out rather than failing the whole answer; the
# summary service's past points (layer 10) read for the track; forecast points given times (their valid time, else
# their hours after the advisory's synoptic time); the speeds' mph-to-knots conversion not needed (motion not kept);
# JTWC not read (GDACS covers its basins).
"""The NHC cyclones feed (fusion phase 4, stage 5): the storms NOAA's National Hurricane Center and Central Pacific
Hurricane Center are advising on (Atlantic, eastern and central North Pacific), from CurrentStorms.json, with each
storm's past points, forecast points, forecast track and cone from the tropical-weather summary map service (one
query a layer covers every storm). Geometry is kept only when it belongs to the storm's current advisory: older
geometry is never relabelled with the newer advisory. Public domain (US government); not official once changed.

Written when no storm was active (22 Nov 2026): the storm layers are read as their published schemas describe them."""

from __future__ import annotations

import json
import logging
import re
from collections.abc import Mapping
from datetime import UTC, datetime, timedelta
from typing import Any, NamedTuple
from urllib.parse import urlsplit

import httpx

from eoatlas.feeds import outside as od
from eoatlas.feeds.envelope import envelope, instant

STATUS_URL = "https://www.nhc.noaa.gov/CurrentStorms.json"
GIS = "https://mapservices.weather.noaa.gov/tropical/rest/services/tropical/NHC_tropical_weather_summary/MapServer"
STATUS_BYTES = 128 * 1024
MAX_STORMS = 32
LAYERS: Mapping[int, tuple[str, int, int]] = {
    5: ("forecast points", 500, 512 * 1024),
    6: ("forecast track", 32, 512 * 1024),
    7: ("forecast cones", 32, 2 * 1024 * 1024),
    10: ("past points", 2_000, 1024 * 1024),
}
"""Layer id: its name, the most features asked, the most bytes read."""
USABLE = timedelta(hours=12)
EARLY = timedelta(minutes=90)
"""NHC stamps an advisory with its nominal time and publishes it up to about half an hour before."""
KMH_PER_KN = 1.852
MAX_CONE_VERTICES = 400
PLACES = 2
SYNOPTIC_H = 6
_ID = re.compile(r"^(?:al|ep|cp)\d{6}$")
_ADV = re.compile(r"^\d{1,3}[A-Za-z]?$")
_SOURCE = re.compile(r"^((?:al|ep|cp)\d{6})-(\d{1,3}[a-z]?)_5day_(pts|lin|pgn)$", re.IGNORECASE)
_PAST = re.compile(r"^((?:al|ep|cp)\d{6})", re.IGNORECASE)
_VALID = re.compile(r"^(\d{2})/(\d{2})(\d{2})$")
_TEXT_BAD = re.compile(r"[\x00-\x1f<>]")
_DV = {"D": "TD", "S": "TS", "H": "HU", "M": "MH"}
_CLASS = re.compile(r"^[A-Z]{1,4}$")
_OUTLOOK = {"al": "atlc", "ep": "epac", "cp": "cpac"}
log = logging.getLogger("eoatlas.feeds")


class Storm(NamedTuple):
    id: str
    name: str
    classification: str
    advisory: str
    issued: datetime
    at: datetime
    lat: float
    lon: float
    wind_kt: int | None
    report: str


def _text(value: object, max_len: int = 80) -> str | None:
    if not isinstance(value, str) or not value.strip() or len(value) > max_len or _TEXT_BAD.search(value):
        return None
    return value.strip()


def advisory(value: object) -> str | None:
    """NHC's advisory number as it compares: "012a" → "12A"."""
    if not isinstance(value, str) or not _ADV.match(value):
        return None
    return re.sub(r"^0+(?=\d)", "", value).upper()


def _issued(value: object, now: datetime) -> datetime | None:
    t = od.iso_instant(value, now=now)
    return t if t is not None and t <= now + EARLY and now - t <= USABLE else None


def _number(value: object, low: float, high: float) -> float | None:
    if value is None or value == "" or isinstance(value, bool):
        return None
    try:
        n = float(value)
    except (TypeError, ValueError):
        return None
    return n if low <= n <= high else None


def _report(value: object, sid: str) -> str:
    """The advisory's own page on www.nhc.noaa.gov, else the basin's outlook (GEV's officialLink rule)."""
    if isinstance(value, str) and len(value) <= 256:
        u = urlsplit(value)
        if (u.scheme == "https" and u.netloc == "www.nhc.noaa.gov" and not u.query and not u.fragment
                and re.fullmatch(r"/text/[A-Z0-9]+\.shtml", u.path)):
            return value
    return f"https://www.nhc.noaa.gov/gtwo.php?basin={_OUTLOOK[sid[:2]]}&fdays=7"


def _storm(raw: object, now: datetime) -> Storm | None:
    if not isinstance(raw, dict) or not isinstance(raw.get("id"), str) or not _ID.match(raw["id"]):
        return None
    fa = raw.get("forecastAdvisory") if isinstance(raw.get("forecastAdvisory"), dict) else {}
    name, cls, adv = _text(raw.get("name")), _text(raw.get("classification"), 16), advisory(fa.get("advNum"))
    issued, at = _issued(fa.get("issuance"), now), _issued(raw.get("lastUpdate"), now)
    place = od.lat_lon(raw.get("latitudeNumeric"), raw.get("longitudeNumeric"))
    if None in (name, cls, adv, issued, at, place):
        return None
    wind = _number(raw.get("intensity"), 0, 300)
    return Storm(raw["id"], name, cls, adv, issued, at, place[0], place[1],  # type: ignore[arg-type, index]
                 round(wind) if wind is not None else None, _report(fa.get("url"), raw["id"]))


def parse_status(payload: object, *, now: datetime) -> list[Storm]:
    """Every well-formed storm with a current advisory, each once; refuses an answer without a storm list."""
    storms = payload.get("activeStorms") if isinstance(payload, dict) else None
    if not isinstance(storms, list) or len(storms) > MAX_STORMS:
        raise ValueError("the NHC status is not a list of active storms")
    out: dict[str, Storm] = {}
    for raw in storms:
        s = _storm(raw, now)
        if s is None:
            log.warning("cyclones-nhc: a storm in CurrentStorms.json is malformed or not current; left out")
        elif s.id not in out:
            out[s.id] = s
    return list(out.values())


def _features(layer: object) -> list[dict[str, Any]]:
    feats = layer.get("features") if isinstance(layer, dict) and not layer.get("exceededTransferLimit") else None
    return [f for f in feats if isinstance(f, dict) and isinstance(f.get("properties"), dict)] if isinstance(feats, list) else []


def _of(layer: object, s: Storm, kind: str) -> list[dict[str, Any]]:
    """The features of this storm's current advisory, as idp_source and advisnum both say."""
    out = []
    for f in _features(layer):
        m = _SOURCE.match(str(f["properties"].get("idp_source", "")))
        if m and m.group(1).lower() == s.id and m.group(3).lower() == kind and advisory(m.group(2)) == s.advisory \
                and advisory(str(f["properties"].get("advisnum", ""))) == s.advisory:
            out.append(f)
    return out


def _point_place(f: dict[str, Any]) -> tuple[float, float] | None:
    g = f.get("geometry")
    c = g.get("coordinates") if isinstance(g, dict) and g.get("type") == "Point" else None
    return od.lat_lon(c[1], c[0]) if isinstance(c, list) and len(c) >= 2 else None


def _valid(value: object, issued: datetime) -> datetime | None:
    """NHC's "DD/HHMM" in the month that puts it nearest the advisory (a forecast can cross a month's end)."""
    m = _VALID.match(value) if isinstance(value, str) else None
    if not m:
        return None
    day, hour, minute = (int(g) for g in m.groups())
    for months in (0, 1, -1):
        y, mo = divmod(issued.month - 1 + months, 12)
        try:
            t = datetime(issued.year + y, mo + 1, day, hour, minute, tzinfo=UTC)
        except ValueError:
            continue
        if abs(t - issued) <= timedelta(days=8):
            return t
    return None


def _forecast(points: list[dict[str, Any]], s: Storm) -> list[dict[str, Any]]:
    synoptic = s.issued.replace(minute=0, second=0, microsecond=0, hour=s.issued.hour - s.issued.hour % SYNOPTIC_H)
    rows: dict[datetime, dict[str, Any]] = {}
    for f in points:
        p, place = f["properties"], _point_place(f)
        tau = _number(p.get("tau"), 0, 168)
        t = _valid(p.get("validtime"), s.issued) or (synoptic + timedelta(hours=tau) if tau is not None else None)
        if place is None or t is None or t <= s.issued:
            continue
        cls = _DV.get(str(p.get("dvlbl", ""))) or (p.get("stormtype") if isinstance(p.get("stormtype"), str) and _CLASS.match(p["stormtype"]) else None)
        rows[t] = {"at": instant(t), "lon": round(place[1], PLACES), "lat": round(place[0], PLACES), "class": cls}
    return [rows[t] for t in sorted(rows)]


def _past(layer: object, s: Storm) -> list[dict[str, Any]]:
    rows: dict[datetime, dict[str, Any]] = {}
    for f in _features(layer):
        p = f["properties"]
        m = _PAST.match(str(p.get("idp_source", "")))
        place = _point_place(f)
        if not m or m.group(1).lower() != s.id or place is None:
            continue
        try:
            hhmm = str(p.get("hhmm", "")).zfill(4)
            t = datetime(int(p["year"]), int(p["month"]), int(p["day"]), int(hhmm[:2]), int(hhmm[2:]), tzinfo=UTC)
        except (KeyError, TypeError, ValueError):
            continue
        if t < s.at:
            cls = p.get("stormtype") if isinstance(p.get("stormtype"), str) and _CLASS.match(p["stormtype"]) else None
            rows[t] = {"at": instant(t), "lon": round(place[1], PLACES), "lat": round(place[0], PLACES), "class": cls}
    return [rows[t] for t in sorted(rows)]


def _cone(features: list[dict[str, Any]]) -> list[list[list[list[float]]]] | None:
    if len(features) != 1 or not isinstance(features[0].get("geometry"), dict):
        return None
    g = features[0]["geometry"]
    polygons = [g.get("coordinates")] if g.get("type") == "Polygon" else g.get("coordinates") if g.get("type") == "MultiPolygon" else None
    try:
        rounded = [[od.rounded([[float(p[0]), float(p[1])] for p in ring], PLACES) for ring in rings] for rings in polygons]  # type: ignore[union-attr]
    except (TypeError, ValueError, IndexError):
        return None
    return od.simplified_polygons(rounded, MAX_CONE_VERTICES)


def record(s: Storm, layers: Mapping[int, object], *, now: datetime) -> dict[str, Any]:
    """One storm as the page reads it: its forecast and cone only when points, track and cone are its current advisory's."""
    points, track, cone = _of(layers.get(5), s, "pts"), _of(layers.get(6), s, "lin"), _of(layers.get(7), s, "pgn")
    current = bool(points) and len(track) == 1 and len(cone) == 1
    here = {"at": instant(s.at), "lon": round(s.lon, PLACES), "lat": round(s.lat, PLACES), "class": s.classification if _CLASS.match(s.classification) else None}
    return {
        "id": f"nhc-{s.id}", "name": s.name, "title": None, "alert": None, "countries": None,
        "agency": "CPHC" if s.id.startswith("cp") else "NHC", "lat": round(s.lat, PLACES), "lon": round(s.lon, PLACES),
        "max_wind_kmh": round(s.wind_kt * KMH_PER_KN) if s.wind_kt else None, "severity": s.classification,
        "issued": instant(s.issued), "track": [*_past(layers.get(10), s), here],
        "forecast": _forecast(points, s) if current else [], "cone": _cone(cone) if current else None, "report": s.report,
    }


def fetch(client: httpx.Client, *, now: datetime) -> tuple[bytes, dict[int, bytes | None]]:
    """The status; then, only if a storm is active, each summary layer once (a failed one is None)."""
    body = od.fetch_capped(client, STATUS_URL, max_bytes=STATUS_BYTES)
    if not parse_status(json.loads(body), now=now):
        return body, {}
    answers: dict[int, bytes | None] = {}
    for layer, (name, count, cap) in LAYERS.items():
        params = {"where": "1=1", "outFields": "*", "outSR": "4326", "f": "geojson", "resultRecordCount": str(count), "geometryPrecision": "4"}
        try:
            answers[layer] = od.fetch_capped(client, f"{GIS}/{layer}/query", max_bytes=cap, params=params)
        except (httpx.HTTPError, od.TooLarge) as exc:
            log.warning("cyclones-nhc: the %s were not answered (%s)", name, exc)
            answers[layer] = None
    return body, answers


def build(status: bytes, answers: Mapping[int, bytes | None], *, now: datetime) -> dict[str, Any]:
    storms = parse_status(json.loads(status), now=now)
    layers: dict[int, object] = {}
    missing = []
    for layer, (name, _, _) in LAYERS.items():
        body = answers.get(layer)
        try:
            layers[layer] = json.loads(body) if body is not None else None
        except ValueError:
            layers[layer] = None
        if storms and layers[layer] is None:
            missing.append(name)
    records = [record(s, layers, now=now) for s in storms]
    return envelope(
        "cyclones-nhc", version=1, true_at=max((s.issued for s in storms), default=now), generated=now,
        source="NOAA NHC CurrentStorms.json and the NHC tropical weather summary map service (mapservices.weather.noaa.gov)",
        licence="Public domain (US government); NOAA asks that changed data not be presented as official government material",
        attribution="Tropical cyclone forecasts: NOAA/NWS National Hurricane Center and Central Pacific Hurricane Center",
        records=records, partial=missing,
    )
