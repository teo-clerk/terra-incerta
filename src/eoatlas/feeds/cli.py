"""``python -m eoatlas.feeds.cli``: fetch CelesTrak's GP data once per update and write the feeds the site serves.

    celestrak   ask every CelesTrak URL due (the fleet's and the catalogue's), into the shared cache
    catalogue   write the published feeds (catalogue.json) from the shared cache
    pack        gzip the shared cache for the feeds branch; unpack restores it on a fresh runner
"""

from __future__ import annotations

import argparse
import logging
from datetime import UTC, datetime
from pathlib import Path

from eoatlas.feeds import catalogue, celestrak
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


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("command", choices=("celestrak", "catalogue", "pack", "unpack"))
    parser.add_argument("--cache", type=Path, default=CACHE)
    parser.add_argument("--out", type=Path, default=OUT, help="catalogue: the folder for the feed files")
    parser.add_argument("--packed", type=Path, default=Path("feeds-state/gp_groups.json.gz"))
    parser.add_argument("--seed", type=Path, help="celestrak: take saved <group>.json answers instead of asking")
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    if args.command == "celestrak":
        if args.seed:
            celestrak.seed(args.cache, args.seed)
            log.info("seeded %s from %s", args.cache, args.seed)
            return 0
        got = celestrak.fetch_urls(args.cache, all_urls())
        log.info("CelesTrak: %d answered, %d failed", len(got.answered), len(got.failed))
        # The curated fleet's cache, from the same answers, for ``eoatlas-elements publish``.
        write_fleet_cache(args.cache.with_name(FLEET_CACHE.name), celestrak.load(args.cache, GP_URLS))
        return 0
    if args.command == "pack":
        celestrak.pack(args.cache, args.packed)
        return 0
    if args.command == "unpack":
        celestrak.unpack(args.packed, args.cache)
        return 0
    for feed, data in catalogue.build(celestrak.load(args.cache, all_urls()), generated=datetime.now(UTC)).items():
        if feed not in catalogue.PUBLISHED:
            continue
        write_json_atomic(args.out / f"{feed}.json", data)
        log.info("%s: %d objects, true at %s, partial %s", feed, data["records"]["count"], data["true_at"], data["partial"])
    return 0


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
