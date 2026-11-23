"""The still picture of air traffic (fusion phase 7, stage 3): each aircraft the air scan heard (adsb.lol.py), once,
with its newest report, in the air, with only what its card says (callsign, type, altitude, speed, track, where and
when) and where the position came from. Read as strictly as the interference map's classifier (gnss.py), whose
helpers it shares; odd values are left out, never published.

Left out: aircraft on the ground (``alt_baro`` "ground") or with no barometric altitude (not known to be in the air),
anything of emitter category set C (surface vehicles and obstacles: the night sample's airport vehicles and towers),
positions older than a minute, and the registration (the card does not need it). Also left out, by readsb's database
flags: aircraft whose owners asked not to be shown (a privacy ICAO address, or the FAA's LADD list) and military ones.
They still count, without anything that names them, in the interference map."""

from __future__ import annotations

import re
from collections.abc import Iterable
from dataclasses import dataclass
from typing import Any

from eoatlas.feeds.gnss import _HEX, MAX_POSITION_AGE_S, _names, _num

_CALLSIGN = re.compile(r"^[A-Z0-9]{1,8}\Z")
_TYPE = re.compile(r"^[A-Z0-9]{2,4}\Z")
MIN_ALT_FT = -2000
MAX_ALT_FT = 60_000
MAX_GS_KT = 1500
COORD_PLACES = 3
"""About 110 m: enough for a still picture seen from orbit, no finer."""
NOT_SHOWN_FLAGS = 1 | 4 | 8
"""readsb's ``dbFlags``: 1 military, 4 a privacy ICAO address (PIA), 8 on the FAA's LADD list (2 is "interesting")."""


@dataclass(frozen=True)
class Plane:
    id: str
    callsign: str | None
    type: str | None
    alt_ft: int
    gs_kt: int | None
    track: int | None
    lat: float
    lon: float
    at_ms: float
    """When its position was reported: its answer's time less the position's age."""
    source: str
    """"adsb" (the aircraft's own report, direct or relayed), "mlat" (multilateration), "tisb" (a radar's, relayed),
    or "other"."""


def _word(value: object, pattern: re.Pattern[str]) -> str | None:
    text = value.strip() if isinstance(value, str) else ""
    return text if pattern.match(text) else None


def _source(a: dict[str, Any]) -> str:
    kind = a.get("type") if isinstance(a.get("type"), str) else ""
    if kind == "mlat" or "lat" in _names(a.get("mlat")):
        return "mlat"
    if kind.startswith("tisb") or "lat" in _names(a.get("tisb")):
        return "tisb"
    return "adsb" if kind.startswith(("adsb", "adsr")) else "other"


def _plane(a: dict[str, Any], now_ms: float) -> Plane | None:
    hex_ = a.get("hex") if isinstance(a.get("hex"), str) else ""
    category = a.get("category")
    flags = a.get("dbFlags")
    if not _HEX.match(hex_) or (isinstance(category, str) and category.startswith("C")):
        return None
    if flags is not None and (not isinstance(flags, int) or isinstance(flags, bool) or flags & NOT_SHOWN_FLAGS):
        return None
    alt, lat, lon, age = _num(a.get("alt_baro")), _num(a.get("lat")), _num(a.get("lon")), _num(a.get("seen_pos"))
    if alt is None or not MIN_ALT_FT <= alt <= MAX_ALT_FT or lat is None or lon is None:
        return None
    if not (-90 <= lat <= 90 and -180 <= lon <= 180) or age is None or not 0 <= age <= MAX_POSITION_AGE_S:
        return None
    gs, track = _num(a.get("gs")), _num(a.get("track"))
    return Plane(
        id=hex_, callsign=_word(a.get("flight"), _CALLSIGN), type=_word(a.get("t"), _TYPE), alt_ft=round(alt),
        gs_kt=round(gs) if gs is not None and 0 <= gs <= MAX_GS_KT else None,
        track=round(track) % 360 if track is not None and 0 <= track <= 360 else None,
        lat=round(lat, COORD_PLACES), lon=round(lon, COORD_PLACES), at_ms=now_ms - age * 1000.0, source=_source(a),
    )


def one_per_plane(answers: Iterable[list[Plane] | None]) -> list[Plane]:
    """Each aircraft once, with its newest report, in the order first heard."""
    best: dict[str, Plane] = {}
    for rows in answers:
        for p in rows or []:
            had = best.get(p.id)
            if had is None or p.at_ms > had.at_ms:
                best[p.id] = p
    return list(best.values())


def read_planes(payload: object) -> list[Plane] | None:
    """One adsb.lol answer's aircraft in the air, each once; None if it has no aircraft list."""
    ac = payload.get("ac") if isinstance(payload, dict) else None
    if not isinstance(ac, list):
        return None
    now_ms = _num(payload.get("now")) or 0.0  # type: ignore[union-attr]
    return one_per_plane([[p for a in ac if isinstance(a, dict) and (p := _plane(a, now_ms)) is not None]])


def columns(planes: list[Plane], from_ms: float) -> dict[str, list[Any]]:
    """The aircraft as columns, sorted by address; ``t`` is each report's time in whole seconds from ``from_ms``."""
    rows = sorted(planes, key=lambda p: p.id)
    return {
        "id": [p.id for p in rows], "callsign": [p.callsign for p in rows], "type": [p.type for p in rows],
        "alt_ft": [p.alt_ft for p in rows], "gs_kt": [p.gs_kt for p in rows], "track": [p.track for p in rows],
        "lat": [p.lat for p in rows], "lon": [p.lon for p in rows],
        "t": [round((p.at_ms - from_ms) / 1000) for p in rows], "source": [p.source for p in rows],
    }
