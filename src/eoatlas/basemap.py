"""The globe's own names and borders, drawn by the page from Natural Earth (public domain).

NASA GIBS serves reference overlays, but on 2026-11-13 the same tile came back transparent, opaque black or as a
server error on successive requests; an opaque tile over the whole Earth hides everything under it. So the page
draws borders, coastlines and names itself, in its own type, from a small file it ships:

- country borders (50 m scale) and coastlines (110 m scale; the imagery shows the coast once you zoom in),
  quantised to 0.01° (about 1 km) and delta-encoded as integers;
- country names at Natural Earth's label points, with its label rank;
- ocean and sea names at hand-placed label points (``SEA_LABELS``): positions chosen for legibility, not
  boundaries.

``eoatlas-basemap`` downloads the three Natural Earth files (pinned, see ``naturalearth.py``), checks them and
writes ``web/public/data/basemap.json``.
"""

from __future__ import annotations

import argparse
import logging
from pathlib import Path

from eoatlas.naturalearth import client, fetch_features, on_globe, write_json_atomic

#: Natural Earth file and the fewest features a sound download has (counts on 2026-11-13: 390, 134, 177).
SOURCES = {
    "borders": ("ne_50m_admin_0_boundary_lines_land.geojson", 300),
    "coastlines": ("ne_110m_coastline.geojson", 100),
    "countries": ("ne_110m_admin_0_countries.geojson", 150),
}
SCALE = 100  # 0.01°
LONG_NAME_MAX = 22  # "Bosnia and Herzegovina" fits; "Democratic Republic of the Congo" keeps "Dem. Rep. Congo"
USER_AGENT = "eoatlas-basemap/0.1"
log = logging.getLogger("eoatlas.basemap")

#: (name, lon, lat, rank): rank 1 oceans, 2 large seas, 3 smaller seas and gulfs.
SEA_LABELS: tuple[tuple[str, float, float, int], ...] = (
    ("Atlantic Ocean", -35.0, 25.0, 1),
    ("Atlantic Ocean", -15.0, -25.0, 1),
    ("Pacific Ocean", -150.0, 20.0, 1),
    ("Pacific Ocean", -120.0, -25.0, 1),
    ("Indian Ocean", 78.0, -20.0, 1),
    ("Arctic Ocean", 0.0, 84.0, 1),
    ("Southern Ocean", 60.0, -62.0, 1),
    ("Mediterranean Sea", 18.0, 34.5, 2),
    ("Caribbean Sea", -75.0, 15.0, 2),
    ("Arabian Sea", 64.0, 15.0, 2),
    ("Bay of Bengal", 88.0, 15.0, 2),
    ("South China Sea", 114.0, 13.0, 2),
    ("Coral Sea", 155.0, -17.0, 2),
    ("Tasman Sea", 160.0, -38.0, 2),
    ("Gulf of Mexico", -90.0, 25.0, 2),
    ("Bering Sea", -178.0, 58.0, 2),
    ("Norwegian Sea", 2.0, 68.0, 2),
    ("North Sea", 3.0, 56.0, 3),
    ("Baltic Sea", 19.5, 57.5, 3),
    ("Black Sea", 34.0, 43.3, 3),
    ("Caspian Sea", 50.5, 42.0, 3),
    ("Red Sea", 38.5, 20.5, 3),
    ("Persian Gulf", 51.5, 27.0, 3),
    ("Adriatic Sea", 15.5, 43.0, 3),
    ("Tyrrhenian Sea", 12.0, 40.0, 3),
    ("Hudson Bay", -85.0, 60.0, 3),
    ("Sea of Japan", 135.0, 40.0, 3),
)


def encode_line(coords: list[tuple[float, float]] | list[list[float]]) -> list[int]:
    """[lon0, lat0, dlon1, dlat1, …] in hundredths of a degree; points that round onto the previous one are dropped."""
    out: list[int] = []
    prev: tuple[int, int] | None = None
    for lon, lat, *_ in coords:
        q = (round(lon * SCALE), round(lat * SCALE))
        if q == prev:
            continue
        out.extend(q if prev is None else (q[0] - prev[0], q[1] - prev[1]))
        prev = q
    return out


def decode_line(encoded: list[int]) -> list[tuple[float, float]]:
    pts: list[tuple[float, float]] = []
    lon = lat = 0
    for i in range(0, len(encoded), 2):
        lon += encoded[i]
        lat += encoded[i + 1]
        pts.append((lon / SCALE, lat / SCALE))
    return pts


def compact_lines(features: list[dict]) -> list[list[int]]:
    """Every LineString and MultiLineString part as an encoded line with at least two distinct points. A part with
    any point off the globe (or NaN) is dropped whole rather than drawn with a jump."""
    out: list[list[int]] = []
    for feature in features:
        geometry = feature.get("geometry") or {}
        kind = geometry.get("type")
        parts = [geometry["coordinates"]] if kind == "LineString" else geometry.get("coordinates", []) if kind == "MultiLineString" else []
        for part in parts:
            if not all(on_globe(float(pt[1]), float(pt[0])) for pt in part):
                continue
            encoded = encode_line(part)
            if len(encoded) >= 4:
                out.append(encoded)
    return out


def country_labels(features: list[dict]) -> list[list]:
    """[name, lon, lat, rank] at Natural Earth's label point, most prominent (lowest rank) first. The long name is
    used when it is short enough to print."""
    rows = []
    for feature in features:
        p = feature.get("properties") or {}
        long_name = str(p.get("NAME_LONG") or "").strip()
        name = long_name if long_name and len(long_name) <= LONG_NAME_MAX else str(p.get("NAME") or "").strip()
        try:
            lon, lat = float(p["LABEL_X"]), float(p["LABEL_Y"])
        except (KeyError, TypeError, ValueError):
            continue
        if not name or not on_globe(lat, lon):
            continue
        rows.append([name, round(lon, 2), round(lat, 2), int(p.get("LABELRANK") or 9)])
    return sorted(rows, key=lambda r: (r[3], r[0]))


def build(features: dict[str, list[dict]]) -> dict:
    return {
        "source": "Natural Earth (naturalearthdata.com): 50 m boundary lines, 110 m coastline, 110 m countries",
        "licence": "Public domain",
        "scale": SCALE,
        "borders": compact_lines(features["borders"]),
        "coastlines": compact_lines(features["coastlines"]),
        "countries": country_labels(features["countries"]),
        "seas": [list(s) for s in SEA_LABELS],
    }


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--out", type=Path, default=Path("web/public/data/basemap.json"))
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    with client(USER_AGENT) as http:
        features = {key: fetch_features(http, name, minimum) for key, (name, minimum) in SOURCES.items()}
    out = build(features)
    write_json_atomic(args.out, out)
    log.info("wrote %d border lines, %d coastlines, %d countries to %s",
             len(out["borders"]), len(out["coastlines"]), len(out["countries"]), args.out)


if __name__ == "__main__":
    main()
