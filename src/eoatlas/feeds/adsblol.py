"""The air scan (fusion phase 7, stage 3): eighteen circles of 250 nautical miles (the most adsb.lol allows) over Europe
and its hot areas, asked once an hour with a generic name and nothing else, stopping at the first refusal; the
interference map's file (``gnss.json``) and the still picture of air traffic (``aircraft.json``) built from that one
scan (gnss.py, aircraft.py).

adsb.lol's open-data page: "license: ODbL 1.0". Without a key it allows 500 requests a day per IP address, counted from
00:00 UTC; over that it answers 429. Eighteen circles an hour are 432 a day, leaving 68 for a shared runner's address or
a run by hand. adsb.lol sends no CORS header, so the browser never asks it: only this job does. The published file is
a derived database and is offered under ODbL 1.0 with the credit, as share-alike asks.

The circles were placed from the allowance, not from a box: a hexagonal packing (no gaps between neighbours) over
35–62° N, 10° W–36° E, without six circles over empty sea, Russia and eastern Ukraine (no civil traffic, little
coverage) and the Algerian coast; the south-eastern circle moved south to take in Cyprus, Lebanon and Israel."""

from __future__ import annotations

import logging
import math
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import httpx

from eoatlas.feeds import aircraft, gnss
from eoatlas.feeds import outside as od
from eoatlas.feeds.envelope import envelope, instant

USER_AGENT = "globe-feed-job/1.0"
"""A generic name: it identifies no person and no project."""
RADIUS_NM = 250
RADIUS_KM = round(RADIUS_NM * 1.852, 1)
DAILY_ALLOWANCE = 500
SCANS_PER_DAY = 24
SPARE_REQUESTS = DAILY_ALLOWANCE - 18 * SCANS_PER_DAY
MAX_BYTES = 8_000_000
PAUSE_S = 8.0
"""Between two requests. adsb.lol also limits bursts, unannounced in its headers: twelve requests a second apart drew a
429 with ``Retry-After: 37`` (2026-11-23). At eight seconds one scan takes about two and a half minutes."""
MAX_WAIT_S = 90.0
"""A 429 asking for at most this long is waited out once; a longer one, or a second, ends the scan."""
EDGE_KM = 75.0
"""The cells' edge (about 14,600 km² each), chosen 2026-11-23 from a daytime scan by the rule written in the phase 7
plan before it was looked at: the smallest edge tried (25, 50, 75, 100 km) at which the median occupied cell holds at
least three aircraft (TOO_FEW in web/src/gnss/style.ts). At 50 km that scan's median cell held 2."""
MAX_ANSWER_AGE = timedelta(minutes=15)
"""An answer older than this, by the job's clock, is not this scan's (a cached or replayed one)."""
MAX_ANSWER_AHEAD = timedelta(minutes=5)
MAX_SPREAD = timedelta(minutes=10)
"""One scan takes about 2.5 minutes, longer with a wait; answers spread wider are not one scan."""
NEAR_MARGIN_KM = 50.0
"""A position (a GPS-loss flag moves it to the last good one) farther than the reach plus this from every circle is
not evidence of the scanned sky."""
KEEP_FULLER_FOR = timedelta(hours=2)
"""A scan cut short does not replace a file this recent that covered more circles: a rerun by hand. Shorter than the
job's three hours between runs, so the last scheduled file never holds a fresh scan back (the page stops drawing a
scan six hours after it)."""
SOURCE = "adsb.lol (api.adsb.lol), aircraft heard within 250 nautical miles of 18 points over Europe, one scan"
LICENCE = "Open Database License (ODbL) 1.0; this file is a derived database, offered under the same licence"
ATTRIBUTION = "Aircraft data: adsb.lol contributors, ODbL 1.0"

CIRCLES: tuple[tuple[float, float], ...] = (
    # The hot areas first, so a scan cut short by a refusal still has them.
    (55.8, 25.3), (62.1, 24.6), (43.3, 37.0), (43.3, 27.1), (34.5, 35.0), (37.1, 28.4),
    (49.6, 26.1), (55.8, 12.4), (49.6, 15.0), (43.3, 17.2), (37.1, 19.3), (37.1, 10.3),
    (43.3, 7.3), (49.6, 3.9), (55.8, -0.4), (43.3, -2.6), (49.6, -7.2), (37.1, -7.7),
)
"""Each circle's centre (lat, lon), in the order asked."""
HOT_AREAS: dict[str, tuple[float, float]] = {
    "Gulf of Finland": (59.5, 26.0), "Kaliningrad": (54.7, 20.5), "Eastern Poland": (52.2, 23.1),
    "Black Sea": (44.0, 34.0), "Romania": (45.0, 27.0), "Cyprus": (35.0, 33.4), "Tel Aviv": (32.1, 34.8),
}
"""Places with long-reported GNSS interference that the scan must reach."""
log = logging.getLogger("eoatlas.feeds")


def saved_name(centre: tuple[float, float]) -> str:
    """The file a circle's answer is kept in (``--keep``) and read from (``--saved``)."""
    return f"adsblol-{centre[0]}_{centre[1]}.json"


def read_saved(folder: Path) -> Scan:
    """A scan from saved answers: the circles whose file is there, in order."""
    answered = [(c, p.read_bytes()) for c in CIRCLES if (p := folder / saved_name(c)).exists()]
    return Scan(answered, None if len(answered) == len(CIRCLES) else "not saved")


def circle_url(centre: tuple[float, float]) -> str:
    return f"https://api.adsb.lol/v2/lat/{centre[0]}/lon/{centre[1]}/dist/{RADIUS_NM}"


def covered_km2(samples: int = 400) -> float:
    """The area within any circle (overlap counted once), by sampling a grid of equal-area strips."""
    earth = 6371.0088
    lat0, lat1, lon0, lon1 = 25.0, 72.0, -20.0, 50.0
    r = RADIUS_KM / earth
    centres = [(math.radians(a), math.radians(b)) for a, b in CIRCLES]
    hit = 0
    for i in range(samples):
        # Rows evenly spaced in sin(lat): every sample stands for the same area.
        s = math.sin(math.radians(lat0)) + (i + 0.5) * (math.sin(math.radians(lat1)) - math.sin(math.radians(lat0))) / samples
        phi = math.asin(s)
        for j in range(samples):
            lam = math.radians(lon0 + (j + 0.5) * (lon1 - lon0) / samples)
            if any(math.acos(max(-1.0, min(1.0, math.sin(phi) * math.sin(p) + math.cos(phi) * math.cos(p) * math.cos(lam - q)))) <= r
                   for p, q in centres):
                hit += 1
    box = earth**2 * math.radians(lon1 - lon0) * (math.sin(math.radians(lat1)) - math.sin(math.radians(lat0)))
    return box * hit / samples**2


@dataclass(frozen=True)
class Scan:
    """The answers of one scan, each with its circle, and what stopped it early (None if every circle answered)."""

    answered: list[tuple[tuple[float, float], bytes]]
    refused: str | None


def retry_seconds(raw: str) -> float | None:
    """The seconds a ``Retry-After`` asks for, if it is whole ASCII seconds short enough to wait out; else None."""
    if not (raw.isascii() and raw.isdigit()):
        return None
    return float(raw) if 0 < int(raw) <= MAX_WAIT_S else None


def _short_wait(exc: httpx.HTTPStatusError) -> float | None:
    """The seconds a 429 asks to wait, if it asks for a short enough while to wait it out."""
    if exc.response.status_code != 429:
        return None
    return retry_seconds(exc.response.headers.get("Retry-After", ""))


def _ask(client: httpx.Client, centre: tuple[float, float], sleep: Callable[[float], None]) -> bytes:
    """One circle's answer; a short 429 is waited out and asked once more."""
    url = circle_url(centre)
    try:
        return od.fetch_capped(client, url, max_bytes=MAX_BYTES, headers={"Accept": "application/json"})
    except httpx.HTTPStatusError as exc:
        wait = _short_wait(exc)
        if wait is None:
            raise
        log.info("air: circle %s asked to wait %.0f s", centre, wait)
        sleep(wait)
        return od.fetch_capped(client, url, max_bytes=MAX_BYTES, headers={"Accept": "application/json"})


def scan(client: httpx.Client, *, pause_s: float = PAUSE_S, sleep: Callable[[float], None] = time.sleep) -> Scan:
    """Asks each circle in turn; a refusal not waited out ends the scan, keeping what came before."""
    answered: list[tuple[tuple[float, float], bytes]] = []
    for i, centre in enumerate(CIRCLES):
        if i and pause_s:
            sleep(pause_s)
        try:
            answered.append((centre, _ask(client, centre, sleep)))
        except httpx.HTTPStatusError as exc:
            log.warning("air: circle %s refused (HTTP %s); the scan stops here", centre, exc.response.status_code)
            return Scan(answered, f"HTTP {exc.response.status_code}")
        except (httpx.HTTPError, od.TooLarge) as exc:
            log.warning("air: circle %s not answered (%s); the scan stops here", centre, exc)
            return Scan(answered, type(exc).__name__)
    return Scan(answered, None)


def _answer_time(payload: object, now: datetime) -> datetime:
    ms = payload.get("now") if isinstance(payload, dict) else None
    if isinstance(ms, bool) or not isinstance(ms, (int, float)) or not math.isfinite(ms):
        raise ValueError("an answer does not say when it was true")
    t = datetime.fromtimestamp(ms / 1000, UTC)
    if now - t > MAX_ANSWER_AGE:
        raise ValueError(f"an answer is {now - t} old, not this scan's")
    if t - now > MAX_ANSWER_AHEAD:
        raise ValueError(f"an answer is dated {t - now} in the future")
    return t


def _near_the_scan(lat_deg: float, lon_deg: float) -> bool:
    earth = 6371.0088
    reach = (RADIUS_KM + NEAR_MARGIN_KM) / earth
    p, q = math.radians(lat_deg), math.radians(lon_deg)
    for lat, lon in CIRCLES:
        a, b = math.radians(lat), math.radians(lon)
        cos_d = math.sin(p) * math.sin(a) + math.cos(p) * math.cos(a) * math.cos(q - b)
        if math.acos(max(-1.0, min(1.0, cos_d))) <= reach:
            return True
    return False


def _fuller_and_recent(previous: object, circles: int, now: datetime) -> bool:
    """Whether the last file covered more circles and is recent enough to keep over this scan."""
    try:
        scan_ = previous["records"]["scan"]  # type: ignore[index]
        true_at = datetime.fromisoformat(str(previous["true_at"]).replace("Z", "+00:00"))  # type: ignore[index]
        return len(scan_["circles"]) > circles and timedelta(0) <= now - true_at <= KEEP_FULLER_FOR
    except (KeyError, TypeError, ValueError):
        return False


@dataclass(frozen=True)
class Checked:
    """A scan's answers once checked as one scan: each answer's JSON, and when the first and last were true."""

    payloads: list[object]
    first: datetime
    seconds: int


def _checked(result: Scan, now: datetime) -> Checked:
    """Refused unless at least half the circles answered, every answer is of now, and they are minutes apart."""
    if now.tzinfo is None:
        raise ValueError("the job's time must say its time zone")
    if len(result.answered) * 2 < len(CIRCLES):
        raise ValueError(f"only {len(result.answered)} of {len(CIRCLES)} circles answered, under half")
    payloads = [gnss.read_answer(body) for _, body in result.answered]
    times = [_answer_time(p, now) for p in payloads]
    if max(times) - min(times) > MAX_SPREAD:
        raise ValueError(f"the answers are spread over {max(times) - min(times)}, not one scan")
    return Checked(payloads, min(times).replace(microsecond=0), round((max(times) - min(times)).total_seconds()))


def _scan_record(result: Scan, checked: Checked, aircraft_heard: int) -> dict[str, Any]:
    return {
        "from": instant(checked.first),
        "seconds": checked.seconds,
        "circles": [[c[0], c[1], RADIUS_KM] for c, _ in result.answered],
        "circles_asked": len(CIRCLES),
        "aircraft": aircraft_heard,
    }


def _file(feed: str, result: Scan, checked: Checked, now: datetime, records: dict[str, Any]) -> dict[str, Any]:
    missing = len(CIRCLES) - len(result.answered)
    return envelope(
        feed, version=1, true_at=checked.first, generated=now, source=SOURCE, licence=LICENCE, attribution=ATTRIBUTION,
        records=records, partial=[f"circles not scanned: {missing}"] if missing else [],
    )


def build_gnss(result: Scan, *, now: datetime, edge_km: float = EDGE_KM, previous: object = None) -> dict[str, Any]:
    """The interference map from one scan: refused (the last file kept) as ``_checked`` says, and unless as many
    circles answered as in ``previous`` (the last file) when that is recent."""
    if now.tzinfo is not None and _fuller_and_recent(previous, len(result.answered), now):
        raise ValueError(f"{len(result.answered)} circles answered, fewer circles than the last file's; it is kept")
    checked = _checked(result, now)
    rows = [r for r in gnss.one_per_aircraft([gnss.normalise(p) for p in checked.payloads]) if _near_the_scan(r.lat, r.lon)]
    scan_ = {**_scan_record(result, checked, len(rows)), "edge_km": edge_km, "degraded": sum(r.degraded for r in rows)}
    return _file("gnss", result, checked, now, {"scan": scan_, "cells": gnss.cells(rows, edge_km=edge_km)})


def build_aircraft(result: Scan, *, now: datetime, previous: object = None) -> dict[str, Any]:
    """The still picture of air traffic from the same scan, refused as the map is (``_checked``, and a recent fuller
    ``previous``), so a rerun keeps both files or replaces both."""
    if now.tzinfo is not None and _fuller_and_recent(previous, len(result.answered), now):
        raise ValueError(f"{len(result.answered)} circles answered, fewer circles than the last file's; it is kept")
    checked = _checked(result, now)
    planes = [p for p in aircraft.one_per_plane(aircraft.read_planes(p) for p in checked.payloads) if _near_the_scan(p.lat, p.lon)]
    records = {"scan": _scan_record(result, checked, len(planes)), **aircraft.columns(planes, checked.first.timestamp() * 1000)}
    return _file("aircraft", result, checked, now, records)
