"""``python -m eoatlas.feeds.cli``: fetch CelesTrak's GP data once per update and write the feeds the site serves.

    celestrak   ask every CelesTrak URL due (the fleet's and the catalogue's), into the shared cache
    catalogue   write the published feeds (catalogue.json) from the shared cache
    pack        gzip the shared cache for the feeds branch; unpack restores it on a fresh runner
    launches    ask Launch Library 2 (two calls) and write launches.json; --saved reads saved answers instead
    perimeters  ask NIFC's WFIGS service (one to five pages) and write perimeters.json
    fires       ask NASA FIRMS for its three 24-hour files and write fires.json
    gdacs       ask GDACS (04:00-06:45 UTC only, a minute between requests) and write cyclones-gdacs.json
    nhc         ask NOAA NHC (the status; the four summary layers only if a storm is active); write cyclones-nhc.json
    wind        ask NOAA's GFS bucket (seven inventories, fourteen ranges of about 78 kB) and write wind.json
    air         ask adsb.lol for 18 circles over Europe (one scan, 8 s apart) and write gnss.json and aircraft.json;
                --keep saves the answers in a folder, --saved reads them back
    cameras     ask Digitraffic for its road weather camera list (one request) and write cameras.json; --saved reads
                weathercam-stations.json from a folder instead
    floods      ask the Copernicus EMS mirror whether it was built again, and if so read its newest flood extents by
                byte range and write floods.json

Each outside feed runs alone: a failure keeps its last file. ``python -m eoatlas.feeds.refresh`` runs them all.
"""

from __future__ import annotations

import argparse
import json
import logging
from datetime import UTC, datetime
from pathlib import Path

from eoatlas.feeds import (
    adsblol,
    cameras,
    catalogue,
    celestrak,
    firms,
    floods,
    gdacs,
    gfs,
    launches,
    nhc,
    perimeters,
)
from eoatlas.feeds import outside as od
from eoatlas.naturalearth import write_json_atomic
from eoatlas.orbits.elements import GP_URLS, write_fleet_cache

CACHE = Path("data/orbits/gp_groups.json")
FLEET_CACHE = Path("data/orbits/gp_cache.json")
OUT = Path("web/public/data/feeds")
log = logging.getLogger("eoatlas.feeds")


def all_urls() -> tuple[str, ...]:
    """The fleet's queries first (the curated satellites matter most), then the catalogue's groups; not Starlink's,
    whose file is not published (catalogue.PUBLISHED)."""
    groups = [celestrak.group_url(g) for g in catalogue.CATALOGUE_GROUPS]
    return tuple(dict.fromkeys([*GP_URLS, *groups]))


def ask_celestrak(cache: Path) -> celestrak.Fetched:
    """Ask every CelesTrak URL due into the shared cache, then write the curated fleet's cache beside it (from the same
    answers, for ``eoatlas-elements publish``). The answer says how many URLs answered and failed."""
    got = celestrak.fetch_urls(cache, all_urls())
    log.info("CelesTrak: %d answered, %d failed", len(got.answered), len(got.failed))
    write_fleet_cache(cache.with_name(FLEET_CACHE.name), celestrak.load(cache, GP_URLS))
    return got


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("command", choices=("celestrak", "catalogue", "pack", "unpack", "launches", "perimeters", "fires", "gdacs", "nhc", "wind", "air", "cameras", "floods"))
    parser.add_argument("--cache", type=Path, default=CACHE)
    parser.add_argument("--out", type=Path, default=OUT, help="catalogue: the folder for the feed files")
    parser.add_argument("--packed", type=Path, default=Path("feeds-state/gp_groups.json.gz"))
    parser.add_argument("--seed", type=Path, help="celestrak: take saved <group>.json answers instead of asking")
    parser.add_argument("--saved", type=Path, help="outside feeds: read saved answers from this folder instead of asking")
    parser.add_argument("--at", type=datetime.fromisoformat, help="with --saved: the time the answers were fetched")
    parser.add_argument("--keep", type=Path, help="air: also save each circle's answer in this folder")
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    if args.command == "celestrak":
        if args.seed:
            celestrak.seed(args.cache, args.seed)
            log.info("seeded %s from %s", args.cache, args.seed)
            return 0
        ask_celestrak(args.cache)
        return 0
    if args.command == "pack":
        celestrak.pack(args.cache, args.packed)
        return 0
    if args.command == "unpack":
        celestrak.unpack(args.packed, args.cache)
        return 0
    if args.command == "launches":
        return 0 if od.run_feed("launches", lambda: _launches(args.saved, args.at), args.out) else 1
    if args.command == "perimeters":
        return 0 if od.run_feed("perimeters", lambda: _perimeters(args.saved, args.at), args.out) else 1
    if args.command == "fires":
        return 0 if od.run_feed("fires", lambda: _fires(args.saved, args.at), args.out) else 1
    if args.command == "gdacs":
        return 0 if od.run_feed("cyclones-gdacs", lambda: _gdacs(args.saved, args.at), args.out) else 1
    if args.command == "nhc":
        return 0 if od.run_feed("cyclones-nhc", lambda: _nhc(args.saved, args.at), args.out) else 1
    if args.command == "wind":
        return 0 if od.run_feed("wind", lambda: _wind(args.saved, args.at), args.out) else 1
    if args.command == "air":
        return 0 if _air(args.saved, args.at, args.keep, args.out) else 1
    if args.command == "cameras":
        return 0 if od.run_feed("cameras", lambda: _cameras(args.saved, args.at), args.out) else 1
    if args.command == "floods":
        return 0 if od.run_feed("floods", lambda: _floods(args.out), args.out) else 1
    for feed, data in catalogue.build(celestrak.load(args.cache, all_urls()), generated=datetime.now(UTC)).items():
        if feed not in catalogue.PUBLISHED:
            continue
        write_json_atomic(args.out / f"{feed}.json", data)
        log.info("%s: %d objects, true at %s", feed, data["records"]["count"], data["true_at"])
        if data["partial"]:
            log.warning("%s: partial, no CelesTrak answer yet for %s", feed, ", ".join(data["partial"]))
    return 0


def _launches(saved: Path | None, at: datetime | None) -> dict:
    if saved is not None:
        previous = saved / "ll2-previous.json"
        return launches.build((saved / "ll2-upcoming.json").read_bytes(),
                              previous.read_bytes() if previous.exists() else None, now=at or datetime.now(UTC))
    with od.make_client() as client:
        upcoming, previous_answer = launches.fetch(client)
    return launches.build(upcoming, previous_answer, now=datetime.now(UTC))


def _cameras(saved: Path | None, at: datetime | None) -> dict:
    if saved is not None:
        return cameras.build((saved / "weathercam-stations.json").read_bytes(), now=at or datetime.now(UTC))
    with od.make_client() as client:
        body = cameras.fetch(client)
    return cameras.build(body, now=datetime.now(UTC))


def _floods(out: Path) -> dict:
    # A hundred small ranges of one file: a line for each would bury the run's own.
    logging.getLogger("httpx").setLevel(logging.WARNING)
    now = datetime.now(UTC)
    with od.make_client() as client:
        records = floods.fetch(client, now=now, previous=_last_file(out / "floods.json"))
    return floods.build(records, now=now)


def _perimeters(saved: Path | None, at: datetime | None) -> dict:
    if saved is not None:
        return perimeters.build(json.loads((saved / "nifc-perimeters.json").read_bytes()), now=at or datetime.now(UTC))
    with od.make_client() as client:
        payload = perimeters.fetch(client)
    return perimeters.build(payload, now=datetime.now(UTC))


def _fires(saved: Path | None, at: datetime | None) -> dict:
    if saved is not None:
        answers = {s.name: (p.read_bytes() if (p := saved / s.url.rsplit("/", 1)[1]).exists() else None) for s in firms.SOURCES}
        return firms.build(answers, now=at or datetime.now(UTC))
    with od.make_client() as client:
        answers = firms.fetch(client)
    return firms.build(answers, now=datetime.now(UTC))


def _gdacs(saved: Path | None, at: datetime | None) -> dict:
    if saved is not None:
        now = at or datetime.now(UTC)
        listing = (saved / "gdacs-events.json").read_bytes()
        ids = [e.eventid for e in gdacs.current_events(json.loads(listing), now=now)]
        geoms = {i: (p.read_bytes() if (p := saved / f"gdacs-{i}.json").exists() else None) for i in ids}
        return gdacs.build(listing, geoms, now=now)
    now = datetime.now(UTC)
    with od.make_client() as client:
        listing, geoms = gdacs.fetch(client, now=now)
    return gdacs.build(listing, geoms, now=datetime.now(UTC))


def _nhc(saved: Path | None, at: datetime | None) -> dict:
    if saved is not None:
        layers = {k: (p.read_bytes() if (p := saved / f"nhc-layer-{k}.json").exists() else None) for k in nhc.LAYERS}
        return nhc.build((saved / "nhc-status.json").read_bytes(), layers, now=at or datetime.now(UTC))
    now = datetime.now(UTC)
    with od.make_client() as client:
        status, layers = nhc.fetch(client, now=now)
    return nhc.build(status, layers, now=now)


def _wind(saved: Path | None, at: datetime | None) -> dict:
    if saved is not None:
        keys = [(hour, comp) for hour in gfs.STEP_HOURS for comp in gfs.COMPONENTS]
        messages = {k: p.read_bytes() for k in keys if (p := saved / gfs.saved_name(*k)).exists()}
        return gfs.build(messages, now=at or datetime.now(UTC))
    with od.make_client() as client:
        cycle, messages = gfs.fetch(client, datetime.now(UTC))
    return gfs.build(messages, now=datetime.now(UTC), cycle=cycle)


def _last_file(path: Path) -> object:
    """The feed's last file, if it is there and reads as JSON (a short scan is not written over a fuller one)."""
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return None


def _air_scan(saved: Path | None, keep: Path | None) -> adsblol.Scan:
    if saved is not None:
        if keep is not None:
            log.warning("air: --keep is ignored with --saved (nothing is asked)")
        return adsblol.read_saved(saved)
    with od.make_client() as client:
        # Its own generic name, not the other feeds' (adsblol.USER_AGENT).
        client.headers["User-Agent"] = adsblol.USER_AGENT
        result = adsblol.scan(client)
    if keep is not None:
        keep.mkdir(parents=True, exist_ok=True)
        for centre, body in result.answered:
            (keep / adsblol.saved_name(centre)).write_bytes(body)
    return result


def _air(saved: Path | None, at: datetime | None, keep: Path | None, out: Path) -> bool:
    """One scan, two files: the interference map and the still picture of air traffic, each kept if refused."""
    try:
        result = _air_scan(saved, keep)
    except Exception as exc:  # the scan's failure, whatever it is, keeps both last files and must not stop the deploy
        log.warning("air: no scan (%s: %s); keeping the last files", type(exc).__name__, exc)
        return False
    if at is not None and saved is None:
        log.warning("air: --at is only for --saved; a scan is dated by its own answers")
    now = (at if saved is not None else None) or datetime.now(UTC)
    maps, planes = _last_file(out / "gnss.json"), _last_file(out / "aircraft.json")
    mapped = od.run_feed("gnss", lambda: adsblol.build_gnss(result, now=now, previous=maps), out)
    pictured = od.run_feed("aircraft", lambda: adsblol.build_aircraft(result, now=now, previous=planes), out)
    return mapped and pictured


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
