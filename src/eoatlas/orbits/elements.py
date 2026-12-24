"""Orbital elements: fetched once per CelesTrak update, cached, and published with their age limits.

No visitor's browser ever calls CelesTrak (doc 04 §7). A scheduled job (or ``eoatlas-elements fetch``)
downloads the Sentinel GP data at most once per two-hour update, as CelesTrak's usage policy requires, and
writes ``elements.json``: every satellite's OMM record, its epoch, its status, its swath and the age limit
:math:`t^*` beyond which the browser must stop drawing its footprint (doc 03 §4, requirement R3).

Elements come as JSON/OMM, never TLE: five-digit catalogue numbers ran out on 2026-07-11 and Sentinel-3C
(100690) has no TLE (SOURCES.md row 14).
"""

from __future__ import annotations

import argparse
import json
import logging
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx

from eoatlas.feeds.celestrak import Fetched, fetch_urls
from eoatlas.naturalearth import write_json_atomic
from eoatlas.orbits.fleet import BY_NORAD, FLEET
from eoatlas.orbits.validate import age_limit

#: The Sentinels by name, and the CelesTrak groups that hold the partners: Landsat and Aqua in "resource", NOAA-20 and
#: NOAA-21 in "weather", Terra in "visual" (it left "resource" by December 2026). All are groups the catalogue asks for
#: too, so none costs a request of its own. Suomi NPP, whose mission has ended, is in none of them any more, and
#: CelesTrak answers 404 for its number: it is published without elements, and the page says so.
GP_URLS = (
    "https://celestrak.org/NORAD/elements/gp.php?NAME=SENTINEL&FORMAT=JSON",
    "https://celestrak.org/NORAD/elements/gp.php?GROUP=resource&FORMAT=JSON",
    "https://celestrak.org/NORAD/elements/gp.php?GROUP=weather&FORMAT=JSON",
    "https://celestrak.org/NORAD/elements/gp.php?GROUP=visual&FORMAT=JSON",
)
MIN_INTERVAL = timedelta(hours=2)
ATTRIBUTION = "Orbital elements: CelesTrak (celestrak.org), GP data; epoch shown per satellite"
EPSILON = 0.1  # footprint tolerance as a fraction of the swath (doc 03 §4)
log = logging.getLogger("eoatlas.elements")


class TooSoon(RuntimeError):
    """CelesTrak updates GP data every two hours; asking again inside the window gets the IP blocked."""


def _write_cache(cache: Path, records: dict[int, dict], times: dict[str, datetime]) -> None:
    write_json_atomic(cache, {
        # The oldest answer is what the published file is "fetched" from.
        "fetched": min(times.values()).isoformat(timespec="seconds"),
        "url_fetched": {u: t.isoformat(timespec="seconds") for u, t in times.items()},
        "records": list(records.values()),
    })


def shared_cache(cache: Path) -> Path:
    """The one cache of CelesTrak's answers (eoatlas.feeds.celestrak), beside the fleet's: the catalogue feed reads
    the same downloads, so "resource" and "weather" are fetched once for both."""
    return cache.with_name("gp_groups.json")


def fetch_gp(cache: Path, *, now: datetime | None = None, client: httpx.Client | None = None) -> list[dict]:
    """The fleet's GP records, each CelesTrak query asked at most once per two hours through the shared cache
    (written after every answer, so a failure part way through never makes a retry ask again for what was
    answered). Only fleet members are kept from the group queries."""
    now = now or datetime.now(UTC)
    got = fetch_urls(shared_cache(cache), GP_URLS, now=now, client=client)
    if got.error is not None:
        raise got.error
    if not got.answered:
        newest = max(got.times.values())
        raise TooSoon(f"cached elements are {now - newest} old; CelesTrak allows one download per update")
    return write_fleet_cache(cache, got)


def write_fleet_cache(cache: Path, got: Fetched) -> list[dict]:
    """The fleet's records from CelesTrak's answers, written where ``publish`` reads them. Only fleet members are
    kept from the group queries; a satellite in two groups keeps whichever record has the newer epoch."""
    records: dict[int, dict] = {}
    for url in GP_URLS:
        for r in got.records.get(url, []):
            n = int(r["NORAD_CAT_ID"])
            if n in BY_NORAD and (n not in records or str(r.get("EPOCH", "")) >= str(records[n].get("EPOCH", ""))):
                records[n] = r
    times = {u: got.times[u] for u in GP_URLS if u in got.times}
    if records and times:
        _write_cache(cache, records, times)
    return list(records.values())


def load_error_model(path: Path) -> dict:
    """The measured SGP4 error growth (``eoatlas-elements validate``), or a clearly labelled provisional one."""
    if path.exists():
        report = json.loads(path.read_text(encoding="utf-8"))
        return {"source": "measured", **report["fleet_model"], "measured": report["measured"],
                "method": report["method"]}
    return {"source": "provisional", "e0_km": 1.0, "growth_km_per_day": 3.0, "max_measured_age_days": 3.0,
            "measured": None, "method": "placeholder pending the precise-orbit comparison (P8-M3.2); not a measurement"}


def publish(gp_records: list[dict], error_model: dict, out: Path, *, fetched: str) -> dict:
    """Write ``elements.json`` for the browser: fleet members only, each with status, swath and age limit."""
    by_id = {int(r["NORAD_CAT_ID"]): r for r in gp_records}
    satellites = []
    for sat in FLEET:
        record = by_id.get(sat.norad)
        # A nadir-track altimeter has no swath to misplace; its track is held to the narrowest imaging swath.
        swath_km = sat.swath.width_km or min(s.swath.width_km for s in FLEET if s.swath.width_km and s.group == "copernicus")
        limit, reason = age_limit(error_model, swath_km, EPSILON)
        satellites.append({**sat.to_dict(), "omm": record, "epoch": record["EPOCH"] + "Z" if record else None,
                           "age_limit_days": limit, "age_limit_set_by": reason, "missing_elements": record is None})
    payload = {"generated": datetime.now(UTC).isoformat(timespec="seconds"), "fetched": fetched,
               "attribution": ATTRIBUTION, "epsilon": EPSILON, "error_model": error_model, "satellites": satellites}
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(payload, indent=1), encoding="utf-8")
    return payload


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    for name in ("fetch", "publish", "validate"):
        p = sub.add_parser(name)
        p.add_argument("--cache", type=Path, default=Path("data/orbits/gp_cache.json"))
        p.add_argument("--errors", type=Path, default=Path("reports/orbits/sgp4_error.json"))
        p.add_argument("--out", type=Path, default=Path("web/public/data/elements.json"))
        p.add_argument("--days", type=float, default=21.0, help="validate: how far back to compare")
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    if args.command == "fetch":
        fetch_gp(args.cache)
    cached = json.loads(args.cache.read_text(encoding="utf-8"))
    if args.command == "validate":
        from eoatlas.orbits.validate import save, validate

        omms = {BY_NORAD[n].name.replace("Sentinel-", "S"): r for r in cached["records"]
                if (n := int(r["NORAD_CAT_ID"])) in (62261, 66315)}
        report = validate(omms, days=args.days)
        save(report, args.errors)
        for name, s in report["satellites"].items():
            log.info("%s: linear %.2f km + %.2f km/day; quadratic %.2f km + %.3f km/day²; t* = %.1f days (%s; %d samples)",
                     name, s["e0_km"], s["growth_km_per_day"], s["quad_e0_km"], s["quad_c_km_per_day2"],
                     s["age_limit_days"], s["age_limit_set_by"], len(s["samples"]))
    payload = publish(cached["records"], load_error_model(args.errors), args.out, fetched=cached["fetched"])
    log.info("published %d satellites to %s (error model: %s)", len(payload["satellites"]), args.out,
             payload["error_model"]["source"])
    return 0


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
