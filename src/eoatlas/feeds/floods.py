"""The floods feed: the extents of recent floods as Copernicus EMS Rapid Mapping delineated them from imagery, read
from the Portolan mirror on Source Cooperative (its guide: AGENTS.md there). They are reference extents of one moment,
not a live measurement; the mirror begins at EMSR656 (March 2023) and lacks some packages, so the file is of recent
activations, never a complete archive.

One extent per area of interest (AOI): a monitoring product maps the same place again, so only the newest delineation
is kept, and if that one maps no flooded area the older one is not shown in its place. The combined file (5.8 GB) is
asked for its attributes only, by byte range; the shapes come from each activation's own small file. While the mirror
has not been built again since the last run, nothing more than its description is asked for."""

from __future__ import annotations

import json
import logging
import re
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pyarrow as pa
import pyarrow.compute as pc

from eoatlas.feeds import outlines, ranged
from eoatlas.feeds import outside as od
from eoatlas.feeds.envelope import envelope, instant

MIRROR = "https://data.source.coop/portolan-mirrors/copernicus-ems-rapid-mapping"
EVENTS = f"{MIRROR}/combined/observed-events/observed-events.parquet"
ABOUT = f"{MIRROR}/combined/observed-events/collection.json"
AOIS = f"{MIRROR}/combined/areas-of-interest/areas-of-interest.parquet"
WINDOW = timedelta(days=90)
"""How far back an image may be. The page draws none older (web/src/families/clockRules.ts, FLOOD_SHOWN_FOR_MS)."""
LONGEST_ACTIVATION = timedelta(days=90)
"""An activation this much older than the window can still have an image inside it."""
MAX_AREAS = 40
MAX_VERTICES = 60_000
"""All the areas together; each gets an equal share, at most MAX_AREA_VERTICES."""
MAX_AREA_VERTICES = 3_000
MAX_AREA_PATCHES = 600
MOST_DRAWN = 1.5
DRAWN_SLACK_HA = 0.1
"""Simplified outlines can cover more than was mapped (a small dry island vanishes); the card says so, and past this
many times the mapped area the drawing is not that flood any more and is left out."""
READ_AGAIN = timedelta(days=1)
"""An unchanged mirror is still read anew this often: the counts of what is not shown change as areas leave the window."""
MAX_ABOUT_BYTES = 1_000_000
MAX_ATTRIBUTE_BYTES = 80_000_000
MAX_SHAPE_BYTES = 400_000_000
"""One activation's file; the largest of the winter of 2026 was 145 MB, a usual one is under 10 MB."""
NAME_LEN = 120
FLOODED = "flooded area"
TYPES = ("FEP", "DEL", "GRA")
YEARLY = frozenset({"Flood", "Storm", "Wildfire"})
"""Categories whose activations the mirror files by year."""
_ACTIVATION = re.compile(r"^EMSR\d{3,4}\Z")
_PRODUCT = re.compile(r"^DEL_[A-Z0-9_]{1,36}\Z")
"""As the page's guard has it (web/src/floods/flood.ts): one odd code would have it refuse the whole file."""
_DATE = re.compile(r"^(\d\d)/(\d\d)/(\d{4})\Z")
_TIME = re.compile(r"^T?(\d\d):(\d\d)(?::(\d\d))?Z\Z")
COLUMNS = ["activation", "activation_name", "category", "countries", "activation_time", "aoi_number", "aoi_name",
           "product_type", "product", "monitoring_number", "dmg_src_date", "dmg_src_time", "dmg_src_name",
           "dmg_src_resolution"]
log = logging.getLogger("eoatlas.feeds")

Key = tuple[str, int]
"""An activation and the number of one of its areas of interest."""


@dataclass(frozen=True)
class Extent:
    """One area's newest delineation, before its shapes are read."""

    key: Key
    product: str
    monitoring: int
    row: dict[str, Any]
    first: datetime
    last: datetime
    sensors: tuple[str, ...]
    resolutions: tuple[str, ...]
    later: tuple[str, datetime] | None


def imaged(date: object, time: object) -> datetime | None:
    """An image's moment from the mirror's two columns ("18/11/2026", "T23:33:00Z", UTC), or None if either is odd."""
    d = _DATE.match(date) if isinstance(date, str) else None
    t = _TIME.match(time) if isinstance(time, str) else None
    if not d or not t:
        return None
    try:
        return datetime(int(d[3]), int(d[2]), int(d[1]), int(t[1]), int(t[2]), int(t[3] or 0), tzinfo=UTC)
    except ValueError:
        return None


def observed_flood() -> pc.Expression:
    """Rows of flooded area observed after the event. Modelled and maximum extents carry the same words in layers of
    their own; a few rows are drawn from an image before the event."""
    phase = pc.field("dmg_src_phase")
    return ((pc.field("source_layer") == "observedEventA") & (pc.utf8_lower(pc.field("notation")) == FLOODED)
            & (phase.is_null() | (phase == "Post-event")))


def _key(row: dict[str, Any]) -> Key | None:
    activation, aoi = row.get("activation"), row.get("aoi_number")
    ok = isinstance(activation, str) and _ACTIVATION.match(activation) and isinstance(aoi, int) and 0 < aoi < 1000
    return (activation, aoi) if ok else None


def newest_delineations(rows: Iterable[dict[str, Any]]) -> dict[Key, int]:
    """The highest monitoring number among each area's delineations, whatever they map."""
    newest: dict[Key, int] = {}
    for row in rows:
        key, n = _key(row), row.get("monitoring_number")
        if key and row.get("product_type") == "DEL" and isinstance(n, int) and n >= 0:
            newest[key] = max(n, newest.get(key, 0))
    return newest


def _texts(rows: list[dict[str, Any]], column: str) -> tuple[str, ...]:
    found = dict.fromkeys(t for r in rows if (t := od.text(r.get(column), 60)))
    return tuple(found)[:6]


def _extent(key: Key, newest: int, groups: dict[tuple[str, int, str], list[dict[str, Any]]], now: datetime) -> Extent | None:
    """The area's newest delineation from its rows by (type, monitoring number, product); None if an image's date or the
    product's code is not one."""
    kind = next(k for k in groups if k[0] == "DEL" and k[1] == newest)
    rows = groups[kind]
    times = [imaged(r.get("dmg_src_date"), r.get("dmg_src_time")) for r in rows]
    if not all(times) or not _PRODUCT.match(kind[2]) or (last := max(times)) > now:
        return None
    others = [(k[0], t) for k, group in groups.items() if k[0] != "DEL"
              for r in group if (t := imaged(r.get("dmg_src_date"), r.get("dmg_src_time"))) and last < t <= now]
    return Extent(key, kind[2], newest, rows[0], min(times), last, _texts(rows, "dmg_src_name"),
                  _texts(rows, "dmg_src_resolution"), max(others, key=lambda o: o[1]) if others else None)


def choose(rows: Iterable[dict[str, Any]], newest: dict[Key, int], *, now: datetime) -> tuple[list[Extent], int, int]:
    """Each area's newest delineation of flood imaged inside the window, the latest image first; how many areas have
    one only in an older delineation (their newest maps no flood, so none is given); how many had an odd date or code."""
    areas: dict[Key, dict[tuple[str, int, str], list[dict[str, Any]]]] = {}
    for row in rows:
        key, n = _key(row), row.get("monitoring_number")
        if key and row.get("product_type") in TYPES and isinstance(n, int) and n >= 0 and isinstance(row.get("product"), str):
            areas.setdefault(key, {}).setdefault((row["product_type"], n, row["product"]), []).append(row)
    extents, receded, undated = [], 0, 0
    for key, groups in areas.items():
        mapped = [k[1] for k in groups if k[0] == "DEL"]
        if not mapped:
            continue
        if (e := _extent(key, max(mapped), groups, now)) is None:
            undated += 1
        elif now - e.last > WINDOW:
            continue
        elif newest.get(key, 0) > max(mapped):
            receded += 1
        else:
            extents.append(e)
    return sorted(extents, key=lambda e: (e.last, e.key), reverse=True), receded, undated


def shapes_url(extent: Extent) -> str:
    """The activation's own observed-event file: ``<category>/[<year>/]<code>/<code>-observed-event/…``."""
    category, code = str(extent.row["category"]), extent.key[0].lower()
    folder = re.sub(r"[^a-z]+", "-", category.lower()).strip("-")
    year = f"/{extent.row['activation_time'].year}" if category in YEARLY else ""
    return f"{MIRROR}/{folder}{year}/{code}/{code}-observed-event/{code}-observed-event.parquet"


def record(extent: Extent, patches: list[outlines.Patch], max_vertices: int) -> dict[str, Any] | None:
    """What the page reads of one area; None if its shapes leave nothing to draw."""
    drawn, within = outlines.trimmed(patches, max_vertices=max_vertices, max_patches=MAX_AREA_PATCHES)
    mapped_ha, drawn_ha = (sum(map(outlines.hectares, shapes)) for shapes in (patches, drawn))
    if not drawn or drawn_ha > MOST_DRAWN * mapped_ha + DRAWN_SLACK_HA:
        return None
    (activation, aoi), row = extent.key, extent.row
    west, south, east, north = outlines.bounds(drawn)
    return {
        "id": f"{activation}-{aoi}",
        "activation": activation,
        "activation_name": od.text(row.get("activation_name"), NAME_LEN),
        "year": row["activation_time"].year,
        "countries": [c for v in (row.get("countries") or [])[:12] if (c := od.text(v, 60))],
        "aoi": aoi,
        "aoi_name": od.text(row.get("aoi_name"), NAME_LEN),
        "product": extent.product,
        "monitoring": extent.monitoring,
        "imaged": instant(extent.last),
        "imaged_from": instant(extent.first) if extent.first != extent.last else None,
        "sensors": list(extent.sensors),
        "resolutions": list(extent.resolutions),
        "later": {"type": extent.later[0], "imaged": instant(extent.later[1])} if extent.later else None,
        "mapped_ha": round(mapped_ha, 2),
        "drawn_ha": round(drawn_ha, 2),
        "patches": len(patches),
        "within_m": within,
        "centre": outlines.inside(drawn[0]),
        "bbox": [west, south, east, north],
        "polygons": drawn,
    }


def _recent(client: httpx.Client, now: datetime) -> list[dict[str, Any]]:
    since = pa.scalar(now - WINDOW - LONGEST_ACTIVATION, type=pa.timestamp("ns", tz="UTC"))
    where = observed_flood() & (pc.field("activation_time") >= since)
    return ranged.read_columns(client, EVENTS, COLUMNS, where, max_bytes=MAX_ATTRIBUTE_BYTES).to_pylist()


def _newest(client: httpx.Client) -> dict[Key, int]:
    columns = ["activation", "aoi_number", "product_type", "monitoring_number"]
    table = ranged.read_columns(client, AOIS, columns, pc.field("product_type") == "DEL", max_bytes=MAX_ATTRIBUTE_BYTES)
    return newest_delineations(table.to_pylist())


def _shapes(client: httpx.Client, extents: list[Extent]) -> dict[Key, list[outlines.Patch]]:
    """The patches of one activation's chosen products, by area."""
    chosen = {(e.key[1], e.product): e.key for e in extents}
    where = observed_flood() & (pc.field("product_type") == "DEL") & pc.field("aoi_number").isin([aoi for aoi, _ in chosen])
    table = ranged.read_columns(client, shapes_url(extents[0]), ["aoi_number", "product", "geometry"], where,
                                max_bytes=MAX_SHAPE_BYTES)
    found: dict[Key, list[outlines.Patch]] = {}
    for aoi, product, shape in zip(*(table[c].to_pylist() for c in ("aoi_number", "product", "geometry")), strict=True):
        if (key := chosen.get((aoi, product))) and shape is not None:
            found.setdefault(key, []).extend(outlines.from_wkb(shape))
    return found


def mirror_built(body: bytes, *, now: datetime) -> datetime:
    """When the mirror last built its combined file, from that file's own description."""
    about = json.loads(body)
    built = od.iso_instant(about.get("updated") if isinstance(about, dict) else None, now=now)
    if built is None or built > now + timedelta(hours=1):
        raise ValueError("the mirror does not say when it was built")
    return built


def still_newest(previous: object, built: datetime, *, now: datetime) -> bool:
    """Whether the last file was made from this same build of the mirror, within a day, with every activation read."""
    records = previous.get("records") if isinstance(previous, dict) and previous.get("version") == 1 else None
    read = od.iso_instant(records.get("read"), now=now) if isinstance(records, dict) else None
    if read is None or not timedelta(0) <= now - read < READ_AGAIN:
        return False
    return records.get("mirror_built") == instant(built) and records.get("unread") == [] \
        and all(isinstance(records.get(k), list) for k in ("areas", "undrawn")) \
        and all(isinstance(records.get(k), int) for k in ("receded", "undated", "beyond"))


def _read_areas(client: httpx.Client, extents: list[Extent]) -> tuple[list[dict[str, Any]], list[str], list[str]]:
    """Each area's record; the activations whose own file could not be read (the others are kept); the areas mapped as
    flooded whose file gives no shape that can be drawn."""
    share = min(MAX_AREA_VERTICES, MAX_VERTICES // max(1, len(extents)))
    records, unread, undrawn = [], [], []
    for activation in dict.fromkeys(e.key[0] for e in extents):
        own = [e for e in extents if e.key[0] == activation]
        try:
            shapes = _shapes(client, own)
        except (httpx.HTTPError, ValueError, KeyError, pa.ArrowException, OSError) as exc:
            log.warning("floods: %s left out (%s: %s)", activation, type(exc).__name__, exc)
            unread.append(activation)
            continue
        for e in own:
            if r := record(e, shapes.get(e.key, []), share):
                records.append(r)
            else:
                undrawn.append(f"{activation}-{e.key[1]}")
    return sorted(records, key=lambda r: (r["imaged"], r["id"]), reverse=True), unread, sorted(undrawn)


def fetch(client: httpx.Client, *, now: datetime, previous: object = None) -> dict[str, Any]:
    """The records of the feed: the last file's own while the mirror has not been built again, read anew otherwise."""
    built = mirror_built(od.fetch_capped(client, ABOUT, max_bytes=MAX_ABOUT_BYTES), now=now)
    if still_newest(previous, built, now=now):
        records = previous["records"]
        oldest = instant(now - WINDOW)
        return {**records, "areas": [a for a in records["areas"] if a["imaged"] >= oldest]}
    extents, receded, undated = choose(_recent(client, now), _newest(client), now=now)
    areas, unread, undrawn = _read_areas(client, extents[:MAX_AREAS])
    if extents and not areas:
        raise ValueError("no activation's shapes could be read")
    return {"mirror_built": instant(built), "read": instant(now), "window_days": WINDOW.days, "receded": receded, "undated": undated,
            "beyond": max(0, len(extents) - MAX_AREAS), "unread": unread, "undrawn": undrawn, "areas": areas}


def build(records: dict[str, Any], *, now: datetime) -> dict[str, Any]:
    notes = [f"{a}: its shapes could not be read" for a in records["unread"]]
    if records["undrawn"]:
        notes.append(f"{', '.join(records['undrawn'])}: mapped, but with no shape that can be drawn")
    if records["undated"]:
        notes.append(f"{records['undated']} areas whose newest delineation has no readable image date or product code")
    if records["beyond"]:
        notes.append(f"the {records['beyond']} oldest areas (the {MAX_AREAS} with the latest images are kept)")
    return envelope(
        "floods", version=1, true_at=now, generated=now,
        source="Copernicus EMS Rapid Mapping delineation products, read from the Portolan mirror on Source Cooperative "
               "(data.source.coop); recent activations only, not a complete archive",
        licence="Free, full and open access, with the source named (Regulation (EU) No 377/2014, Delegated Regulation (EU) No 1159/2013)",
        attribution="Copernicus Emergency Management Service (© European Union)",
        records=records, partial=notes,
    )
