# Ported from God's Eye View 0.3.0 (MIT, © 2026 Bilawal Sidhu): src/layers/launches/model.js
# Changes: Python, in the feed job; upcoming launches too, normal mode; payloads, landings and colours left out; links,
# texts, places, statuses and precisions checked (outside.py); no image republished.
"""The launches feed (fusion phase 4, stage 1): Launch Library 2's next 30 launches and last 10, two calls a run (the
anonymous limit is 15 an hour), reduced to what a launch's card says. Launch Library 2's terms: "You are free to use
the data in any way, shape, or form, and share what you create with it" (thespacedevs.com FAQ, read 2026-11-22). Its
images carry their own licences, some non-commercial, so none is republished."""

from __future__ import annotations

import json
import logging
from datetime import datetime
from typing import Any

import httpx

from eoatlas.feeds import outside as od
from eoatlas.feeds.envelope import envelope, instant

BASE = "https://ll.thespacedevs.com/2.3.0"
UPCOMING = f"{BASE}/launches/upcoming/"
PREVIOUS = f"{BASE}/launches/previous/"
UPCOMING_COUNT = 30
PREVIOUS_COUNT = 10
MAX_LAUNCHES = UPCOMING_COUNT + PREVIOUS_COUNT
MAX_BYTES = 2_000_000
NAME_LEN = 120
USER_AGENT = od.USER_AGENT
STATUSES = frozenset({"Go", "TBD", "TBC", "Success", "Failure", "Partial Failure", "Hold", "In Flight"})
"""Launch Library 2's status words; anything else is said as Unknown."""
PRECISIONS = frozenset({"SEC", "MIN", "HR", "DAY", "W", "M", "Q1", "Q2", "Q3", "Q4", "H1", "H2", "Y", "NET"})
log = logging.getLogger("eoatlas.feeds")


def _coordinate(value: object) -> float | None:
    """God's Eye View's finiteCoordinate: an absent value (None, "", a boolean) is not zero."""
    if value is None or isinstance(value, bool) or (isinstance(value, str) and not value.strip()):
        return None
    try:
        number = float(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return None
    return number if number == number and abs(number) != float("inf") else None


def _place(pad: dict[str, Any]) -> tuple[float, float] | None:
    location = pad.get("location") if isinstance(pad.get("location"), dict) else {}
    lon_text, _, lat_text = str(location.get("coordinates") or "").partition(",")
    lat = _coordinate(pad.get("latitude"))
    lon = _coordinate(pad.get("longitude"))
    lat = lat if lat is not None else _coordinate(lat_text)
    lon = lon if lon is not None else _coordinate(lon_text)
    return od.lat_lon(lat, lon)


def _name(value: object) -> str | None:
    return od.text(value.get("name") if isinstance(value, dict) else None, NAME_LEN)


def _best_link(*lists: object) -> str | None:
    """The https link with the lowest priority number (Launch Library's first choice) from the lists given."""
    links = [x for lst in lists if isinstance(lst, list) for x in lst if isinstance(x, dict)]
    ranked = sorted(links, key=lambda x: x.get("priority") if isinstance(x.get("priority"), int) else 99)
    return next((u for x in ranked if (u := od.https_link(x.get("url")))), None)


def _one(raw: dict[str, Any], *, upcoming: bool, now: datetime) -> dict[str, Any] | None:
    pad = raw.get("pad") if isinstance(raw.get("pad"), dict) else {}
    place = _place(pad)
    net = od.iso_instant(raw.get("net"), now=now)
    ident = od.safe_id(raw.get("id"))
    if place is None or net is None or ident is None:
        return None
    mission = raw.get("mission") if isinstance(raw.get("mission"), dict) else {}
    status = raw.get("status") if isinstance(raw.get("status"), dict) else {}
    precision = raw.get("net_precision") if isinstance(raw.get("net_precision"), dict) else {}
    start = od.iso_instant(raw.get("window_start"), now=now)
    end = od.iso_instant(raw.get("window_end"), now=now)
    location = pad.get("location") if isinstance(pad.get("location"), dict) else {}
    probability = raw.get("probability")
    rocket = raw.get("rocket") if isinstance(raw.get("rocket"), dict) else {}
    return {
        "id": ident,
        "name": od.text(raw.get("name"), NAME_LEN) or "Unnamed launch",
        "net": instant(net),
        "precision": precision.get("abbrev") if precision.get("abbrev") in PRECISIONS else None,
        "window": [instant(start), instant(end)] if start and end and start <= end else None,
        "status": status.get("abbrev") if status.get("abbrev") in STATUSES else "Unknown",
        "status_text": od.text(status.get("name"), NAME_LEN),
        "probability": probability if isinstance(probability, int) and not isinstance(probability, bool) and 0 <= probability <= 100 else None,
        "provider": _name(raw.get("launch_service_provider")),
        "rocket": _name(rocket.get("configuration")),
        "mission": od.text(mission.get("name"), NAME_LEN),
        "mission_type": od.text(mission.get("type"), NAME_LEN),
        "mission_text": od.text(mission.get("description")),
        "orbit": _name(mission.get("orbit")),
        "pad": od.text(pad.get("name"), NAME_LEN),
        "site": od.text(location.get("name"), NAME_LEN),
        "country": od.text((location.get("country") or {}).get("alpha_2_code") if isinstance(location.get("country"), dict) else None, 3),
        "lat": round(place[0], 4),
        "lon": round(place[1], 4),
        "webcast": _best_link(raw.get("vid_urls"), mission.get("vid_urls")),
        "info": _best_link(raw.get("info_urls"), mission.get("info_urls")),
        "fail_reason": od.text(raw.get("failreason")),
        "upcoming": upcoming,
    }


def normalise(payload: object, *, upcoming: bool, now: datetime) -> list[dict[str, Any]]:
    """Launch Library 2's ``results``, each launch reduced and checked; a launch without a place or a time is left out."""
    launches = payload.get("results") if isinstance(payload, dict) else payload
    if not isinstance(launches, list):
        return []
    out = [_one(raw, upcoming=upcoming, now=now) for raw in launches if isinstance(raw, dict)]
    return [r for r in out if r is not None]


def fetch(client: httpx.Client) -> tuple[bytes, bytes | None]:
    """The next launches (required) and the last ones (kept out if refused, the feed then partial)."""
    upcoming = od.fetch_capped(client, UPCOMING, max_bytes=MAX_BYTES, params={"limit": UPCOMING_COUNT, "mode": "normal"})
    try:
        previous: bytes | None = od.fetch_capped(client, PREVIOUS, max_bytes=MAX_BYTES,
                                                 params={"limit": PREVIOUS_COUNT, "mode": "normal"})
    except (httpx.HTTPError, od.TooLarge) as exc:
        log.warning("launches: the last launches were not answered (%s); the feed is partial", exc)
        previous = None
    return upcoming, previous


def build(upcoming: bytes, previous: bytes | None, *, now: datetime) -> dict[str, Any]:
    nexts = normalise(json.loads(upcoming), upcoming=True, now=now)
    if not nexts:
        raise ValueError("Launch Library 2 listed no next launch")
    try:
        lasts = normalise(json.loads(previous), upcoming=False, now=now) if previous is not None else []
    except ValueError as exc:  # a 200 that is not JSON (an error page): the next launches still go out
        log.warning("launches: the last launches' answer is not JSON (%s); the feed is partial", exc)
        previous, lasts = None, []
    by_id = {r["id"]: r for r in lasts} | {r["id"]: r for r in nexts}
    records = sorted(by_id.values(), key=lambda r: r["net"])[:MAX_LAUNCHES]
    return envelope(
        "launches", version=1, true_at=now, generated=now,
        source="Launch Library 2 by The Space Devs (ll.thespacedevs.com), its next and last launches",
        licence="Free to use and share with value added (thespacedevs.com FAQ); its images are not republished",
        attribution="Launch data: The Space Devs, Launch Library 2",
        records=records, partial=[] if previous is not None else ["previous launches"],
    )
