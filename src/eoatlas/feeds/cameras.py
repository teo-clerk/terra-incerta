"""The road cameras' list (fusion phase 8, stage 1): Fintraffic's road weather cameras from Digitraffic's station list,
one request a run, kept as the columns the page draws and opens. Digitraffic's licence: "Fintraffic's open data is
licensed under the Creative Commons 4.0 By license", credited "Source: Fintraffic / digitraffic.fi, license CC 4.0 BY"
(read for the ships, 2026-11-23). The job never fetches a picture: a camera's card asks weathercam.digitraffic.fi for
its newest one when it opens. New code: God's Eye View does not read Digitraffic's cameras.

The list names a station like ``kt51_Inkoo`` (road 51, Inkoo); a view's own name and the road's are only in each
station's details, one request per station, which this job does not make. So the road and the place come from the
name, and the page numbers the views."""

from __future__ import annotations

import json
import math
import re
from datetime import datetime
from typing import Any

import httpx

from eoatlas.feeds import outside as od
from eoatlas.feeds.envelope import envelope

STATIONS = "https://tie.digitraffic.fi/api/weathercam/v1/stations"
USER_AGENT = "globe-feed-job/1.0"
DIGITRAFFIC_USER = "globe-feed-job"
MAX_BYTES = 3_000_000
MAX_FILE_BYTES = 1_000_000
MIN_CAMERAS = 200
MAX_VIEWS = 9
PLACE_LEN = 60
COORD_PLACES = 4
# Finland and the Åland Islands, with a margin.
LAT_RANGE = (59.4, 70.3)
LON_RANGE = (19.0, 31.8)
COLUMNS = ("id", "name", "road", "lat", "lon", "views")

SOURCE = "Fintraffic's road weather cameras, from Digitraffic's station list (tie.digitraffic.fi)"
LICENCE = "CC BY 4.0 (creativecommons.org/licenses/by/4.0)"
ATTRIBUTION = "Source: Fintraffic / digitraffic.fi, license CC 4.0 BY"

_STATION_ID = re.compile(r"C[0-9]{5}")
_VIEW_ID = re.compile(r"C[0-9]{7}")
# "kt51_Inkoo", "vt_21_Ylitornio", "vt12 Hollola", "Tie 170 Vuosaari": the road's class (main, regional, ...) or
# "Tie" (road), its number, then the place.
_ROAD = re.compile(r"(?:(?:vt|kt|st|mt|yt)_?|tie\s+)([0-9]{1,5})[\s_,]+(.+)", re.IGNORECASE | re.ASCII)


def road_and_place(name: object) -> tuple[int | None, str | None]:
    """The road's number and the place from a station's name; the whole name, tidied, when it names no road."""
    if not isinstance(name, str):
        return None, None
    # Only printable characters, as the publish check and the page require (a soft hyphen or a private-use
    # character would pass od.text and then stop the publish).
    tidy = "".join(" " if ch.isspace() else ch for ch in name if ch.isprintable() or ch.isspace()).strip()
    match = _ROAD.fullmatch(tidy)
    road, rest = (int(match[1]), match[2]) if match else (None, tidy)
    place = od.text(rest.replace("_", " "), PLACE_LEN)
    return (road, place) if place else (None, None)


def _number(value: object) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        return None
    return float(value)


def _views(station_id: str, presets: object) -> list[str]:
    if not isinstance(presets, list):
        return []
    ids = {p.get("id") for p in presets if isinstance(p, dict) and p.get("inCollection") is True}
    return sorted(i for i in ids if isinstance(i, str) and _VIEW_ID.fullmatch(i) and i.startswith(station_id))[:MAX_VIEWS]


def _camera(feature: object) -> dict[str, Any] | None:
    """One station as kept, or None when it is not gathering, is a test, lies outside Finland or has no view."""
    if not isinstance(feature, dict) or not isinstance(feature.get("properties"), dict):
        return None
    props, geometry = feature["properties"], feature.get("geometry")
    station_id = props.get("id")
    if not isinstance(station_id, str) or not _STATION_ID.fullmatch(station_id) or props.get("collectionStatus") != "GATHERING":
        return None
    raw_name = props.get("name")
    if not isinstance(raw_name, str) or raw_name.strip().upper().startswith("TEST"):
        return None
    coords = geometry.get("coordinates") if isinstance(geometry, dict) else None
    lon, lat = (_number(coords[0]), _number(coords[1])) if isinstance(coords, list) and len(coords) >= 2 else (None, None)
    if lat is None or lon is None or not (LAT_RANGE[0] <= lat <= LAT_RANGE[1] and LON_RANGE[0] <= lon <= LON_RANGE[1]):
        return None
    road, place = road_and_place(raw_name)
    views = _views(station_id, props.get("presets"))
    if place is None or not views:
        return None
    return {"id": station_id, "name": place, "road": road, "lat": round(lat, COORD_PLACES), "lon": round(lon, COORD_PLACES),
            "views": views}


def columns(body: bytes, *, min_cameras: int = MIN_CAMERAS) -> dict[str, list[Any]]:
    """The kept cameras as columns, sorted by id, each once; refused under ``min_cameras`` (a broken answer)."""
    payload = json.loads(body)
    features = payload.get("features") if isinstance(payload, dict) else None
    if not isinstance(features, list):
        raise ValueError("Digitraffic's answer lists no stations")
    by_id: dict[str, dict[str, Any]] = {}
    for feature in features:
        camera = _camera(feature)
        if camera is not None:
            by_id.setdefault(camera["id"], camera)
    if len(by_id) < min_cameras:
        raise ValueError(f"only {len(by_id)} cameras kept, under {min_cameras}: not the whole list")
    kept = [by_id[k] for k in sorted(by_id)]
    return {column: [c[column] for c in kept] for column in COLUMNS}


def fetch(client: httpx.Client) -> bytes:
    return od.fetch_capped(client, STATIONS, max_bytes=MAX_BYTES,
                           headers={"User-Agent": USER_AGENT, "Digitraffic-User": DIGITRAFFIC_USER})


def build(body: bytes, *, now: datetime) -> dict[str, Any]:
    data = envelope("cameras", version=1, true_at=now, generated=now, source=SOURCE, licence=LICENCE,
                    attribution=ATTRIBUTION, records=columns(body))
    if len(json.dumps(data, separators=(",", ":"))) > MAX_FILE_BYTES:
        raise ValueError(f"the cameras' file is over {MAX_FILE_BYTES} bytes")
    return data
