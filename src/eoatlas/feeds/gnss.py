# Ported from God's Eye View 0.3.0 (MIT, © 2026 Bilawal Sidhu): src/layers/gnss/records.js
# Changes: Python, in the feed job; one scan of overlapping circles instead of a rolling window over the views a visitor
# looks at, so each aircraft is counted once across the scan (its freshest report); the job's own equal-area hexagons
# (hexgrid.py) instead of H3; provenance said in the feed's words, not as an object.
"""Low navigation accuracy reported by aircraft, binned into cells (fusion phase 7, stage 3).

Aircraft broadcasting ADS-B versions 1 and 2 (DO-260A/B) say how far to trust their own position: NIC (the integrity
containment radius) and NACp (position accuracy). Many aircraft in one area reporting low values is a navigation
integrity anomaly. Jamming or spoofing is one common cause, so such cells are a well-known public proxy for GNSS
interference, but avionics faults and old transponders report low values too: interference is a second, unvalidated
reading, never what the map says first.

Three parts, from three places:
- the per-aircraft rule, defined by God's Eye View: NIC below 7 (unless NIC 0, unknown, with NACp 10 or more), or NACp
  below 8 (the US 14 CFR 91.227(c) ADS-B Out minima, which are not an interference classifier), or readsb's
  ``gpsOkBefore`` flag;
- the cell formula and bands, gpsjam.org's: 100 × max(0, degraded − 1) / aircraft, under 2 % low, 2–10 % medium, over
  10 % high;
- the window: one scan, a single instant (the job's; God's Eye View gathers 30 minutes of what a visitor looks at)."""

from __future__ import annotations

import json
import math
import re
from collections import defaultdict
from dataclasses import asdict, dataclass
from typing import Any

from eoatlas.feeds import hexgrid as hg

QUALIFYING_TYPES = frozenset({"adsb_icao", "mlat"})
"""The position source may switch to MLAT after GPS is lost; the quality fields must still be the aircraft's own."""
QUALIFYING_VERSIONS = frozenset({1, 2})
"""Only DO-260A/B define NIC and NACp as read here; readsb does not decode version 3's as version 3."""
NIC_BELOW = 7
"""NIC under 7: a containment radius of 0.2 nautical miles or more."""
NACP_BELOW = 8
"""NACp under 8: a position uncertain by 93 m or more."""
MAX_POSITION_AGE_S = 60.0
"""A position older than this is not evidence of the sky now."""
MEDIUM_PERCENT = 2.0
HIGH_PERCENT = 10.0
_HEX = re.compile(r"^~?[0-9a-f]{6}\Z")


@dataclass(frozen=True)
class Row:
    """One aircraft's integrity facts. ``at_ms``, when its position was reported (its answer's time less the
    position's age), only picks the newer of two reports of the same aircraft: answers are asked seconds apart, so
    their ages are not comparable."""

    hex: str
    lat: float
    lon: float
    nic: float | None
    nacp: float | None
    gps_lost: bool
    degraded: bool
    at_ms: float = 0.0

    def as_dict(self) -> dict[str, Any]:
        d = asdict(self)
        d.pop("at_ms")
        return d


def _num(value: object) -> float | None:
    """A JSON number: not a boolean, not a string, finite."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    return float(value) if math.isfinite(value) else None


def _names(value: object) -> set[str]:
    """The fields readsb says were derived (by TIS-B or MLAT) rather than reported by the aircraft."""
    return {v for v in value if isinstance(v, str)} if isinstance(value, list) else set()


def read_answer(body: bytes) -> object:
    """adsb.lol's answer as JSON (a refusal page that is not JSON is an error, raised)."""
    return json.loads(body)


def _row(a: dict[str, Any], now_ms: float) -> Row | None:
    hex_ = a.get("hex") if isinstance(a.get("hex"), str) else ""
    kind, version = a.get("type"), _num(a.get("version"))
    # Checked as a string and a number before any lookup: a list or an object from the answer is not hashable.
    if not _HEX.match(hex_) or not isinstance(kind, str) or kind not in QUALIFYING_TYPES:
        return None
    if version not in QUALIFYING_VERSIONS or _num(a.get("alt_baro")) is None:
        return None
    derived = _names(a.get("tisb")) | _names(a.get("mlat"))
    nic = _num(a.get("nic")) if "nic" not in derived else None
    nacp = _num(a.get("nac_p")) if "nac_p" not in derived else None
    lat, lon = _num(a.get("lat")), _num(a.get("lon"))
    if lat is None or lon is None or abs(lat) > 90 or abs(lon) > 180:
        return None
    age = _num(a.get("seen_pos"))
    if age is None or age < 0 or age > MAX_POSITION_AGE_S:
        return None
    # readsb shows the flag while GPS is lost (15 s to 15 min after the last good position) and drops it on recovery;
    # the evidence is placed at that last good position, not at a later MLAT estimate.
    ok_before = _num(a.get("gpsOkBefore"))
    gps_lost = ok_before is not None and ok_before > 0
    if nic is None and nacp is None and not gps_lost:
        return None
    ok_lat, ok_lon = _num(a.get("gpsOkLat")), _num(a.get("gpsOkLon"))
    if gps_lost and ok_lat is not None and ok_lon is not None and abs(ok_lat) <= 90 and abs(ok_lon) <= 180:
        lat, lon = ok_lat, ok_lon
    degraded = gps_lost or (nacp is not None and nacp < NACP_BELOW) or (
        nic is not None and nic < NIC_BELOW and not (nic == 0 and nacp is not None and nacp >= 10))
    return Row(hex_, lat, lon, nic, nacp, gps_lost, degraded, now_ms - age * 1000.0)


def _newest(rows: list[Row]) -> list[Row]:
    """Each aircraft once, with its newest report, in the order first heard."""
    best: dict[str, Row] = {}
    for row in rows:
        had = best.get(row.hex)
        if had is None or row.at_ms > had.at_ms:
            best[row.hex] = row
    return list(best.values())


def normalise(payload: object) -> list[Row] | None:
    """One adsb.lol answer reduced to its aircraft's integrity facts, each aircraft once; None if it has no aircraft
    list. Reports are dated from the answer's ``now`` (ms), 0 if it has none."""
    ac = payload.get("ac") if isinstance(payload, dict) else None
    if not isinstance(ac, list):
        return None
    now_ms = _num(payload.get("now")) or 0.0
    return _newest([row for a in ac if isinstance(a, dict) and (row := _row(a, now_ms)) is not None])


def one_per_aircraft(answers: list[list[Row] | None]) -> list[Row]:
    """A scan's answers joined, each aircraft once with its newest report: the circles overlap, and an aircraft
    counted twice would beat the one-aircraft discount."""
    return _newest([row for rows in answers for row in rows or []])


def level(aircraft: int, degraded: int) -> tuple[float, str]:
    """gpsjam.org's cell formula and bands: the first degraded aircraft is discounted, then under 2 % is low, 2–10 %
    medium and over 10 % high."""
    percent = 100.0 * max(0, degraded - 1) / aircraft if aircraft > 0 else 0.0
    band = "high" if percent > HIGH_PERCENT else "medium" if percent >= MEDIUM_PERCENT else "low"
    return percent, band


def cells(rows: list[Row], *, edge_km: float) -> list[dict[str, Any]]:
    """One cell for each hexagon with at least one aircraft (gpsjam.org has no minimum), sorted by id."""
    tally: dict[hg.Cell, list[int]] = defaultdict(lambda: [0, 0])
    for row in rows:
        t = tally[hg.cell_of(row.lat, row.lon, edge_km)]
        t[0] += 1
        t[1] += int(row.degraded)
    out = []
    for cell, (n, bad) in tally.items():
        percent, band = level(n, bad)
        lat, lon = hg.centre(cell, edge_km)
        out.append({
            "id": hg.cell_id(cell, edge_km),
            "lat": round(lat, 4), "lon": round(lon, 4),
            "ring": [[round(a, 4), round(b, 4)] for a, b in hg.ring(cell, edge_km)],
            "aircraft": n, "degraded": bad, "percent": round(percent, 1), "level": band,
        })
    return sorted(out, key=lambda c: c["id"])
