"""The offline place index behind the globe's search box: Natural Earth's populated places, compacted.

Searching a name must not send what the visitor types anywhere, so the index ships with the site. Natural Earth's
10 m populated places (about 7,300 towns and cities, public domain) are reduced to name, country, position to a
thousandth of a degree (about 100 m, finer than a town) and population, largest first so the commonest answer
to an ambiguous name comes first. ``eoatlas-places`` downloads the file once and writes
``web/public/data/places.json``.
"""

from __future__ import annotations

import argparse
import logging
from pathlib import Path

from eoatlas.naturalearth import client, features_of, fetch_features, on_globe, write_json_atomic

SOURCE_FILE = "ne_10m_populated_places_simple.geojson"
MIN_PLACES = 5_000  # the file holds about 7,300; far fewer means a truncated or wrong download
SOURCE = "Natural Earth 10 m populated places (naturalearthdata.com)"
USER_AGENT = "eoatlas-places/0.1"
DIGITS = 3
log = logging.getLogger("eoatlas.places")


__all__ = ["compact_places", "features_of", "main"]


def _row(feature: dict) -> list | None:
    props = feature.get("properties") or {}
    name = str(props.get("name") or "").strip()
    country = str(props.get("adm0name") or "").strip()
    try:
        lat, lon = float(props["latitude"]), float(props["longitude"])
    except (KeyError, TypeError, ValueError):
        return None
    if not name or not on_globe(lat, lon):
        return None
    pop = props.get("pop_max")
    population = int(pop) if isinstance(pop, (int, float)) and pop > 0 else 0
    return [name, country, round(lat, DIGITS), round(lon, DIGITS), population]


def compact_places(features: list[dict]) -> dict:
    """Name, country, lat, lon, population for every usable place, largest first, duplicates once."""
    seen: set[tuple] = set()
    rows: list[list] = []
    for feature in features:
        row = _row(feature)
        if row is None:
            continue
        key = (row[0], row[1], row[2], row[3])
        if key in seen:
            continue
        seen.add(key)
        rows.append(row)
    rows.sort(key=lambda r: (-r[4], r[0]))
    return {
        "source": SOURCE,
        "licence": "Public domain",
        "fields": ["name", "country", "lat", "lon", "population"],
        "places": rows,
    }


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--out", type=Path, default=Path("web/public/data/places.json"))
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    with client(USER_AGENT) as http:
        out = compact_places(fetch_features(http, SOURCE_FILE, MIN_PLACES))
    write_json_atomic(args.out, out)
    log.info("wrote %d places to %s", len(out["places"]), args.out)


if __name__ == "__main__":
    main()
