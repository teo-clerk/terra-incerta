"""NOAA GFS's wind 10 m above the ground, for the globe's moving wind (fusion phase 5, stage 2,
docs/plans/2026-11-fusion-phase5.md).

The newest complete cycle of the 1° forecast on NOAA's open data bucket: for each of seven steps three hours apart
(f000 to f018), the step's inventory (``.idx``) locates the two messages for the wind 10 m above the ground, and one
range request each fetches them (about 78 kB). ``eoatlas.feeds.grib2`` decodes them. The inventory only locates: what
a message is (its cycle, step, component, height and grid) comes from its own header, checked here before anything is
written. Values are rounded to 0.1 m/s and written as whole decimetres a second, row 0 at 90° N and column 0 at 0° E,
as web/src/wind/model.ts reads them.

Idea from God's Eye View: server/providers/wind/gfs.js (an inventory, then range requests). The code is new.
"""

from __future__ import annotations

import json
import logging
import math
import time
from collections.abc import Mapping
from dataclasses import asdict, dataclass
from datetime import UTC, datetime, timedelta
from itertools import pairwise
from typing import Any

import httpx
import numpy as np

from eoatlas.feeds import grib2
from eoatlas.feeds import outside as od
from eoatlas.feeds.envelope import envelope, instant

BUCKET = "https://noaa-gfs-bdp-pds.s3.amazonaws.com"
#: Eighteen hours ahead: a cycle is complete about 3 h 40 min after it starts and the job runs every three hours, so
#: twelve hours would run out before the next cycle could replace it (measured 22 Nov 2026; see the phase 5 plan).
STEP_HOURS = (0, 3, 6, 9, 12, 15, 18)
CYCLE = timedelta(hours=6)
#: Cycles looked at before the current one: a day's worth.
LOOK_BACK = 4
LEVEL = "10 m above ground"
#: The inventory's names for each component.
COMPONENTS = {"u": "UGRD", "v": "VGRD"}
HEIGHT_M = 10
#: An inventory is about 40 kB.
MAX_INVENTORY_BYTES = 256 * 1024
#: The file written: seven steps of two 360 x 181 grids is about 3.1 MB; the page refuses more than this too.
MAX_FILE_BYTES = 5 * 1024 * 1024
#: A cycle older than this is not the newest any more, whatever the bucket says.
MAX_CYCLE_AGE = timedelta(days=2)
#: A clock running a little fast on either side is not a cycle from the future.
CLOCK_SLACK = timedelta(minutes=5)
DECIMETRES = 10
#: The whole run's time, under the workflow step's six minutes, so a slow source is cut off with a reason.
RUN_DEADLINE_S = 240.0
#: A missing key: S3 answers 404, or 403 where listing is not allowed.
MISSING = (403, 404)
# The bytes as stored: a byte cap counts what arrives only if nothing is compressed, and a range is of the file itself.
AS_STORED = {"Accept-Encoding": "identity"}
log = logging.getLogger("eoatlas.feeds")


@dataclass(frozen=True)
class Grid:
    """A regular latitude-longitude grid: ``nx`` x ``ny`` points from (``lo1``, ``la1``), ``dx`` east and ``dy`` south."""

    nx: int
    ny: int
    lo1: float
    la1: float
    dx: float
    dy: float


GRID = Grid(nx=360, ny=181, lo1=0.0, la1=90.0, dx=1.0, dy=1.0)


def cycle_of(now: datetime) -> datetime:
    """The cycle that started last: 00, 06, 12 or 18 UTC."""
    if now.tzinfo is None:
        raise ValueError("a time without its zone could be any cycle")
    t = now.astimezone(UTC)
    return t.replace(hour=t.hour - t.hour % 6, minute=0, second=0, microsecond=0)


def file_url(cycle: datetime, hour: int) -> str:
    """The 1° file of one step of one cycle on NOAA's bucket; its inventory is the same with ``.idx``."""
    return f"{BUCKET}/gfs.{cycle:%Y%m%d}/{cycle:%H}/atmos/gfs.t{cycle:%H}z.pgrb2.1p00.f{hour:03d}"


def saved_name(hour: int, comp: str) -> str:
    """A message's file name in a folder of saved answers (``--saved``)."""
    return f"f{hour:03d}-{comp}.grib2"


def _step_words(hour: int) -> str:
    return "anl" if hour == 0 else f"{hour} hour fcst"


def _entries(inventory: bytes) -> list[tuple[int, str, str, str, str]]:
    """Each line's (offset, date, variable, level, step), in the file's order; offsets must rise."""
    entries: list[tuple[int, str, str, str, str]] = []
    for line in inventory.decode("ascii").splitlines():
        if not line.strip():
            continue
        parts = line.split(":")
        if len(parts) < 6 or not parts[1].isdigit():
            raise ValueError(f"not an inventory line: {line[:80]!r}")
        entries.append((int(parts[1]), parts[2], parts[3], parts[4], parts[5]))
    if any(b[0] <= a[0] for a, b in pairwise(entries)):
        raise ValueError("the inventory's offsets are not in order")
    return entries


def wind_ranges(inventory: bytes, cycle: datetime, hour: int) -> dict[str, tuple[int, int]]:
    """The byte ranges (first, last, both included) of the u and v messages 10 m above the ground in one step's
    inventory; ValueError unless both are there once each, for this cycle and step, each ended by the next message."""
    entries = _entries(inventory)
    date, step = f"d={cycle:%Y%m%d%H}", _step_words(hour)
    out: dict[str, tuple[int, int]] = {}
    for i, (offset, when, variable, level, said_step) in enumerate(entries):
        comp = next((c for c, name in COMPONENTS.items() if name == variable), None)
        if comp is None or level != LEVEL:
            continue
        if when != date:
            raise ValueError(f"the inventory is for {when}, not the {cycle:%H}Z cycle asked")
        if said_step != step:
            raise ValueError(f"the inventory's step is {said_step!r}, not {step!r}")
        if comp in out:
            raise ValueError(f"the inventory lists {variable} at {LEVEL} twice")
        if i + 1 == len(entries):
            raise ValueError(f"{variable} is the last message: its end is not stated")
        last = entries[i + 1][0] - 1
        if last - offset + 1 > grib2.MAX_MESSAGE_BYTES:
            raise ValueError(f"{variable} would be {last - offset + 1} bytes, larger than any 1° wind message")
        out[comp] = (offset, last)
    if set(out) != set(COMPONENTS):
        raise ValueError(f"the inventory does not list both wind messages at {LEVEL}")
    return out


class _Budget:
    """The time left of the run, given to each request as its deadline."""

    def __init__(self, seconds: float) -> None:
        self.stop = time.monotonic() + seconds

    def left(self) -> float:
        left = self.stop - time.monotonic()
        if left <= 0:
            raise od.TooSlow(f"the wind run took longer than {RUN_DEADLINE_S:.0f} s")
        return left


def newest_cycle(client: httpx.Client, now: datetime, budget: _Budget | None = None) -> tuple[datetime, bytes]:
    """The newest cycle whose last step's inventory is out (the current cycle first, then six hours back at a time, up
    to a day), and that inventory. A missing inventory is a 404 or 403; any other refusal is an error."""
    budget = budget or _Budget(RUN_DEADLINE_S)
    for back in range(LOOK_BACK + 1):
        cycle = cycle_of(now) - back * CYCLE
        try:
            return cycle, od.fetch_capped(client, file_url(cycle, STEP_HOURS[-1]) + ".idx", max_bytes=MAX_INVENTORY_BYTES,
                                          deadline_s=budget.left(), headers=AS_STORED)
        except httpx.HTTPStatusError as exc:
            if exc.response.status_code not in MISSING:
                raise
            log.info("wind: the %s cycle is not complete yet", f"{cycle:%d %H}Z")
    raise ValueError("no complete GFS cycle in the last 24 h")


def fetch(client: httpx.Client, now: datetime) -> tuple[datetime, dict[tuple[int, str], bytes]]:
    """The newest complete cycle and its fourteen messages: seven inventories (the last one already read) and fourteen ranges,
    all within one time budget."""
    budget = _Budget(RUN_DEADLINE_S)
    cycle, last_inventory = newest_cycle(client, now, budget)
    messages: dict[tuple[int, str], bytes] = {}
    for hour in STEP_HOURS:
        inventory = last_inventory if hour == STEP_HOURS[-1] else od.fetch_capped(
            client, file_url(cycle, hour) + ".idx", max_bytes=MAX_INVENTORY_BYTES, deadline_s=budget.left(), headers=AS_STORED)
        for comp, (first, last) in wind_ranges(inventory, cycle, hour).items():
            body = od.fetch_capped(client, file_url(cycle, hour), max_bytes=grib2.MAX_MESSAGE_BYTES, headers=AS_STORED,
                                   expect_range=(first, last), deadline_s=budget.left())
            if len(body) != last - first + 1:
                raise ValueError(f"f{hour:03d} {comp}: {len(body)} bytes answered for a range of {last - first + 1}")
            messages[(hour, comp)] = body
    return cycle, messages


def check_field(field: grib2.Field, comp: str, hour: int, cycle: datetime, grid: Grid) -> None:
    """ValueError unless the decoded message is the one its place says: component, height, cycle, step and grid."""
    if field.component != comp:
        raise ValueError(f"f{hour:03d} {comp}: the message holds the {field.component} component")
    if field.height_m != HEIGHT_M:
        raise ValueError(f"f{hour:03d} {comp}: the wind {field.height_m} m above the ground, not {HEIGHT_M} m")
    if field.run != cycle:
        raise ValueError(f"f{hour:03d} {comp}: from the {field.run:%d %H}Z cycle, not {cycle:%d %H}Z")
    if field.forecast_hours != hour:
        raise ValueError(f"f{hour:03d} {comp}: the message is step f{field.forecast_hours:03d}")
    pairs = ((field.lo1, grid.lo1), (field.la1, grid.la1), (field.di, grid.dx), (field.dj, grid.dy))
    if (field.ni, field.nj) != (grid.nx, grid.ny) or not all(math.isclose(a, b, abs_tol=1e-6) for a, b in pairs):
        raise ValueError(f"f{hour:03d} {comp}: a {field.ni} x {field.nj} grid from {field.la1}, {field.lo1}, not the expected one")


def decimetres(field: grib2.Field) -> list[int]:
    """The values to the nearest 0.1 m/s (halves to even), as whole decimetres a second."""
    return np.rint(np.asarray(field.values) * DECIMETRES).astype(np.int64).tolist()


def build(messages: Mapping[tuple[int, str], bytes], *, now: datetime, grid: Grid | None = None,
          cycle: datetime | None = None) -> dict[str, Any]:
    """wind.json from the ten messages of one cycle (``cycle``, if given, the one they were fetched as); ValueError for
    anything missing, mislabelled, not recent or too large."""
    if now.tzinfo is None:
        raise ValueError("a time without its zone cannot say whether a cycle is recent")
    grid = grid or GRID
    wanted = {(hour, comp) for hour in STEP_HOURS for comp in COMPONENTS}
    if set(messages) != wanted:
        raise ValueError(f"messages missing: {sorted(wanted - set(messages))}")
    fields = {key: grib2.decode(body) for key, body in messages.items()}
    fetched_as, cycle = cycle, fields[(STEP_HOURS[0], "u")].run
    if fetched_as is not None and cycle != fetched_as:
        raise ValueError(f"the messages are from the {cycle:%d %H}Z cycle, not the {fetched_as:%d %H}Z one fetched")
    if cycle > now + CLOCK_SLACK or now - cycle > MAX_CYCLE_AGE:
        raise ValueError(f"the {cycle:%d %b %H}Z cycle is not recent at {now:%d %b %H:%M}Z")
    steps = []
    for hour in STEP_HOURS:
        step: dict[str, Any] = {"valid": instant(cycle + timedelta(hours=hour))}
        for comp in COMPONENTS:
            field = fields[(hour, comp)]
            check_field(field, comp, hour, cycle, grid)
            step[comp] = decimetres(field)
        steps.append(step)
    data = envelope(
        "wind", version=1, true_at=cycle, generated=now,
        source=f"NOAA GFS 1° forecast, wind 10 m above the ground, the {cycle:%H}Z cycle of {cycle:%d %b %Y}, steps "
               "f000 to f018 three hours apart (NOAA Open Data Dissemination, noaa-gfs-bdp-pds)",
        licence="NOAA data disseminated through NODD are open to the public and can be used as desired; attribution "
                "requested; modified data may not be presented as original, unaltered NOAA data",
        attribution="Contains modified NOAA GFS data (wind rounded to 0.1 m/s)",
        records={"grid": asdict(grid), "issued": instant(cycle), "steps": steps},
    )
    size = len(json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode())
    if size > MAX_FILE_BYTES:
        raise ValueError(f"wind.json would be {size} bytes, more than {MAX_FILE_BYTES}")
    return data
