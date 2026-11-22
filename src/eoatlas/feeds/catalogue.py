"""The catalogue feed (phase 3 of the fusion): CelesTrak's groups joined into one columnar file of about 1,340
satellites. Starlink's 11,000 can be built into a file of their own, which is not published (PUBLISHED).

Each object is listed once, with the groups it came in (a bit field over the file's own list of group names: the page
classes it from them, web/src/catalogue/classes.ts) and its newest elements, in the columns SGP4 needs.
"""

from __future__ import annotations

import math
from datetime import datetime
from typing import Any

from eoatlas.feeds.celestrak import Fetched, group_url
from eoatlas.feeds.envelope import envelope

CATALOGUE_GROUPS = ("stations", "visual", "gps-ops", "glo-ops", "galileo", "beidou", "geo", "resource", "weather",
                    "planet", "sar", "science")
STARLINK_GROUP = "starlink"
# The files the site serves. Starlink's 11,000 points failed the frame gate (docs/plans/2026-11-fusion-phase3.md,
# stage 2 as built), so no page reads its file: it is neither asked of CelesTrak nor published. build() can still make
# it, for the way back in (a reckoning in the vertex shader).
PUBLISHED = ("catalogue",)
VERSION = 1

#: Columns besides ``count`` and ``groups``; every one is as long as the count.
COLUMNS = ("norad", "name", "cospar", "bits", "epoch", "n", "e", "i", "raan", "argp", "ma", "bstar", "ndot", "nddot")
_ELEMENTS = {"n": "MEAN_MOTION", "e": "ECCENTRICITY", "i": "INCLINATION", "raan": "RA_OF_ASC_NODE",
             "argp": "ARG_OF_PERICENTER", "ma": "MEAN_ANOMALY", "bstar": "BSTAR", "ndot": "MEAN_MOTION_DOT",
             "nddot": "MEAN_MOTION_DDOT"}

SOURCE = "CelesTrak GP data (celestrak.org), groups {groups}"
LICENCE = "No licence stated; republished under CelesTrak's usage policy (one download per two-hour update)"
ATTRIBUTION = "Orbital elements: CelesTrak (celestrak.org), GP data; each satellite's epoch is shown with it"


def _epoch_ms(text: str) -> int:
    return round(datetime.fromisoformat(text.rstrip("Z") + "+00:00").timestamp() * 1000)


#: The page's check (web/src/catalogue/decode.ts) refuses a whole file over one record outside these, so each record is
#: held to them here: a catalogue number, a closed orbit, and a mean motion SGP4 can run.
MAX_NORAD = 9_999_999
MAX_MEAN_MOTION = 20.0
MAX_NAME = 128
MAX_COSPAR = 16


def _usable(r: dict) -> bool:
    """Whether SGP4 can run from the record and the page will take it: a catalogue number, an epoch, every element a
    finite number, an eccentricity in [0, 1) and a mean motion in (0, 20) revolutions a day."""
    try:
        norad = int(r["NORAD_CAT_ID"])
        _epoch_ms(str(r["EPOCH"]))
        finite = all(isinstance(r.get(k), int | float) and not isinstance(r.get(k), bool) and math.isfinite(r[k])
                     for k in _ELEMENTS.values())
        return (finite and 1 <= norad <= MAX_NORAD and 0 <= r["ECCENTRICITY"] < 1
                and 0 < r["MEAN_MOTION"] < MAX_MEAN_MOTION)
    except (KeyError, TypeError, ValueError):
        return False


def _join(fetched: Fetched, groups: tuple[str, ...]) -> tuple[dict[int, dict], dict[int, int]]:
    """Each object once, with its newest record and the bits of every group it came in."""
    newest: dict[int, dict] = {}
    bits: dict[int, int] = {}
    for b, group in enumerate(groups):
        for r in fetched.records.get(group_url(group), []):
            if not _usable(r):
                continue
            n = int(r["NORAD_CAT_ID"])
            bits[n] = bits.get(n, 0) | (1 << b)
            if n not in newest or _epoch_ms(str(r["EPOCH"])) > _epoch_ms(str(newest[n]["EPOCH"])):
                newest[n] = r
    return newest, bits


def _columns(objects: list[dict], bits: dict[int, int], groups: tuple[str, ...]) -> dict[str, Any]:
    out: dict[str, Any] = {"groups": list(groups), "count": len(objects)}
    out["norad"] = [int(r["NORAD_CAT_ID"]) for r in objects]
    out["name"] = [str(r.get("OBJECT_NAME", "")).strip()[:MAX_NAME] for r in objects]
    out["cospar"] = [str(r.get("OBJECT_ID", "")).strip()[:MAX_COSPAR] for r in objects]
    out["bits"] = [bits[int(r["NORAD_CAT_ID"])] for r in objects]
    out["epoch"] = [_epoch_ms(str(r["EPOCH"])) for r in objects]
    for column, key in _ELEMENTS.items():
        out[column] = [float(r[key]) for r in objects]
    return out


def _times(fetched: Fetched, groups: tuple[str, ...]) -> tuple[datetime | None, list[str]]:
    """The oldest answer among the groups, and the groups kept from an older fetch or never answered."""
    answered = [fetched.times[group_url(g)] for g in groups if group_url(g) in fetched.times]
    failed = {u for u in fetched.failed}
    partial = [g for g in groups if group_url(g) not in fetched.records or group_url(g) in failed]
    return (min(answered) if answered else None), partial


def build(fetched: Fetched, *, generated: datetime) -> dict[str, dict]:
    """Both feed files, ready to write: ``catalogue`` and ``starlink`` (only the first is published, see PUBLISHED)."""
    cat_objects, cat_bits = _join(fetched, CATALOGUE_GROUPS)
    star_objects, star_bits = _join(fetched, (STARLINK_GROUP,))
    # A Starlink also in another group (a bright one, say) is listed in the catalogue only.
    only_star = {n: r for n, r in star_objects.items() if n not in cat_objects}
    files = {}
    for feed, groups, objects, bits in (("catalogue", CATALOGUE_GROUPS, cat_objects, cat_bits),
                                        ("starlink", (STARLINK_GROUP,), only_star, star_bits)):
        true_at, partial = _times(fetched, groups)
        ordered = [objects[n] for n in sorted(objects)]
        files[feed] = envelope(feed, version=VERSION, true_at=true_at or generated,
                               source=SOURCE.format(groups=", ".join(groups)), licence=LICENCE,
                               attribution=ATTRIBUTION, records=_columns(ordered, bits, groups), partial=partial,
                               generated=generated)
    return files
