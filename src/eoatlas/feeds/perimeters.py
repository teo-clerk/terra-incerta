# Ported from God's Eye View 0.3.0 (MIT, © 2026 Bilawal Sidhu): src/layers/perimeters/records.js, server/providers/firePerimeters.js
# Changes: Python, in the feed job; fewer fields (the polygon's own mapped area added); times as UTC instants; outlines
# rounded to 4 decimals and simplified to a vertex cap; ids, texts and the containment checked; InciWeb not read.
"""The perimeters feed (fusion phase 4, stage 2): the United States' current wildfire perimeters, from NIFC's
WFIGS interagency perimeters service, one request a page (at most five pages), outlines generalised by the service to
about 100 m. One malformed incident is left out without blanking the rest (God's Eye View's rule). The service states
a liability disclaimer and no restriction on use; it is credited as NIFC / WFIGS."""

from __future__ import annotations

import json
import logging
from datetime import datetime
from typing import Any

import httpx

from eoatlas.feeds import outside as od
from eoatlas.feeds.envelope import envelope, instant

SERVICE = ("https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/"
           "WFIGS_Interagency_Perimeters_Current/FeatureServer/0/query")
FIELDS = (
    "poly_IncidentName", "attr_UniqueFireIdentifier", "attr_IncidentSize", "poly_GISAcres", "attr_PercentContained",
    "attr_POOState", "attr_IncidentTypeCategory", "attr_FireDiscoveryDateTime", "poly_DateCurrent", "attr_FireCause",
    "attr_TotalIncidentPersonnel", "attr_CpxName",
)
MAX_PAGES = 5
MAX_PAGE_BYTES = 8_000_000
MAX_PERIMETERS = 400
MAX_VERTICES = 2_000
"""One perimeter's outline, all its rings together."""
MAX_RAW_VERTICES = 50_000
"""An outline larger than this as answered is left out before simplifying (which grows with the square of its size)."""
MAX_ACRES = 1e8
"""The page refuses a larger area (web/src/fires/perimeter.ts): a number above it is a typing slip, not kept."""
NAME_LEN = 120
PLACES = 4
"""About 10 m: a fire of a few hundred square metres keeps an outline (at 100 m it would round to a point)."""
KINDS = frozenset({"WF", "RX", "CX"})
"""Wildfire, prescribed fire, complex: WFIGS's incident type categories."""
log = logging.getLogger("eoatlas.feeds")


def _rings_ok(rings: object) -> bool:
    return isinstance(rings, list) and all(
        isinstance(ring, list) and len(ring) >= 4
        and all(isinstance(p, list) and len(p) >= 2 and od.lat_lon(p[1], p[0]) is not None for p in ring)
        for ring in rings)


Polygons = list[list[list[list[float]]]]


def _polygons(geometry: object) -> tuple[Polygons, list[float]] | None:
    """A Polygon or MultiPolygon as a list of polygons (each a list of rings), and the centre of its vertices; None if
    malformed or empty. A fire smaller than the outline's precision keeps its centre and no outline."""
    if not isinstance(geometry, dict):
        return None
    kind, coords = geometry.get("type"), geometry.get("coordinates")
    polygons = [coords] if kind == "Polygon" else coords if kind == "MultiPolygon" else None
    if not isinstance(polygons, list):
        return None
    kept = [rings for rings in polygons if isinstance(rings, list) and rings]
    if not kept or not all(_rings_ok(rings) for rings in kept):
        return None
    if sum(len(ring) for rings in kept for ring in rings) > MAX_RAW_VERTICES:
        return None
    points = [p for rings in kept for ring in rings for p in ring]
    centre = [round(sum(float(p[0]) for p in points) / len(points), PLACES), round(sum(float(p[1]) for p in points) / len(points), PLACES)]
    rounded = [[od.rounded([[float(p[0]), float(p[1])] for p in ring], PLACES) for ring in rings] for rings in kept]
    return od.simplified_polygons(rounded, MAX_VERTICES) or [], centre


def _number(value: object, low: float = 0.0, high: float = float("inf")) -> float | None:
    if isinstance(value, bool) or not isinstance(value, int | float) or not (low <= value <= high):
        return None
    return round(float(value), 1)


def _when(value: object, now: datetime) -> str | None:
    t = od.epoch_ms_instant(value, now=now)
    return instant(t) if t else None


def _one(feature: object, now: datetime) -> dict[str, Any] | None:
    if not isinstance(feature, dict) or not isinstance(feature.get("properties"), dict):
        return None
    p = feature["properties"]
    shape = _polygons(feature.get("geometry"))
    unique = p.get("attr_UniqueFireIdentifier")
    ident = od.safe_id(unique) if isinstance(unique, str) and unique else od.safe_id(str(feature.get("id") or ""))
    if shape is None or ident is None:
        return None
    polygons, centre = shape
    state = od.text(p.get("attr_POOState"), 8)
    personnel = p.get("attr_TotalIncidentPersonnel")
    contained = _number(p.get("attr_PercentContained"), 0, 100)
    return {
        "id": ident,
        "name": od.text(p.get("poly_IncidentName"), NAME_LEN),
        "acres": _number(p.get("attr_IncidentSize"), 0, MAX_ACRES),
        "mapped_acres": _number(p.get("poly_GISAcres"), 0, MAX_ACRES),
        "contained": int(contained) if contained is not None else None,
        "state": state.removeprefix("US-") if state else None,
        "kind": kind if isinstance(kind := p.get("attr_IncidentTypeCategory"), str) and kind in KINDS else None,
        "discovered": _when(p.get("attr_FireDiscoveryDateTime"), now),
        "updated": _when(p.get("poly_DateCurrent"), now),
        "cause": od.text(p.get("attr_FireCause"), NAME_LEN),
        "personnel": personnel if isinstance(personnel, int) and not isinstance(personnel, bool) and 0 <= personnel < 100_000 else None,
        "complex": od.text(p.get("attr_CpxName"), NAME_LEN),
        "centre": centre,
        "polygons": polygons,
    }


def _size(row: dict[str, Any]) -> float:
    return max(row["acres"] or 0.0, row["mapped_acres"] or 0.0)


def read(payload: object, *, now: datetime) -> tuple[list[dict[str, Any]], list[str]]:
    """Every well-formed incident once, the largest kept when there are more than the page takes, and what was left
    out in words; an answer that is not a feature collection, or holds no perimeter at all, is refused whole (an empty
    answer is far likelier an outage than a country without a fire, and refusing it keeps the last file)."""
    features = payload.get("features") if isinstance(payload, dict) else None
    if not isinstance(features, list):
        raise ValueError("the perimeters answer is not a feature collection")
    if not features:
        raise ValueError("the perimeters answer holds no perimeter")
    rows: dict[str, dict[str, Any]] = {}
    for feature in features:
        row = _one(feature, now)
        if row is not None and row["id"] not in rows:
            rows[row["id"]] = row
    notes = []
    if dropped := len(features) - len(rows):
        notes.append(f"{dropped} malformed, repeated or too detailed to draw")
    ranked = sorted(rows.values(), key=_size, reverse=True)
    if len(ranked) > MAX_PERIMETERS:
        notes.append(f"the {len(ranked) - MAX_PERIMETERS} smallest of {len(ranked)} (the {MAX_PERIMETERS} largest are kept)")
    return ranked[:MAX_PERIMETERS], notes


def normalise(payload: object, *, now: datetime) -> list[dict[str, Any]]:
    return read(payload, now=now)[0]


def _more(payload: dict[str, Any]) -> bool:
    props = payload.get("properties") if isinstance(payload.get("properties"), dict) else {}
    return payload.get("exceededTransferLimit") is True or props.get("exceededTransferLimit") is True


def fetch(client: httpx.Client) -> dict[str, Any]:
    """Every page of the service's answer, joined, while it says there are more (at most MAX_PAGES)."""
    params = {"where": "1=1", "outFields": ",".join(FIELDS), "maxAllowableOffset": "0.001", "geometryPrecision": "4",
              "outSR": "4326", "f": "geojson"}
    features: list[Any] = []
    for _ in range(MAX_PAGES):
        page_params = params if not features else {**params, "resultOffset": str(len(features))}
        payload = json.loads(od.fetch_capped(client, SERVICE, max_bytes=MAX_PAGE_BYTES, params=page_params))
        if not isinstance(payload, dict) or not isinstance(payload.get("features"), list):
            raise ValueError("the perimeters answer is not a feature collection")
        features.extend(payload["features"])
        if not _more(payload) or not payload["features"]:
            break
    return {"type": "FeatureCollection", "features": features}


def build(payload: object, *, now: datetime) -> dict[str, Any]:
    records, notes = read(payload, now=now)
    return envelope(
        "perimeters", version=1, true_at=now, generated=now,
        source="NIFC WFIGS Interagency Perimeters, current (services3.arcgis.com), the United States' wildfires",
        licence="Public information with a liability disclaimer and no stated restriction on use (NIFC Open Data)",
        attribution="Fire perimeters: NIFC, WFIGS interagency perimeters",
        records=records, partial=notes,
    )
