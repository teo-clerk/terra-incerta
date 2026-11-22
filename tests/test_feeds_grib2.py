"""The GRIB2 reader for NOAA GFS's 10 m wind (fusion phase 5, stage 0).

The fixtures are four real messages from the 1° GFS on NOAA's open data bucket (22 Nov 2026: the 06Z analysis's u and
v, the 00Z analysis's u, the 06Z six-hour forecast's v). The values they must decode to were written down once by
ecCodes 2.50 in a scratch environment (tests/fixtures/gfs/reference.json); ecCodes is not a project dependency.
"""

from __future__ import annotations

import json
import struct
from datetime import UTC, datetime
from pathlib import Path
from typing import ClassVar

import numpy as np
import pytest

from eoatlas.feeds import grib2

FIXTURES = Path(__file__).parent / "fixtures" / "gfs"
REFERENCE = json.loads((FIXTURES / "reference.json").read_text())["messages"]
NAMES = sorted(REFERENCE)


def message(name: str) -> bytes:
    return (FIXTURES / f"{name}.grib2").read_bytes()


def patched(buf: bytes, at: int, new: bytes) -> bytes:
    return buf[:at] + new + buf[at + len(new):]


def section_start(buf: bytes, number: int) -> int:
    """Where a section starts (its length field), walking the sections as the format lays them out."""
    at = 16
    while buf[at:at + 4] != b"7777":
        if buf[at + 4] == number:
            return at
        at += struct.unpack(">I", buf[at:at + 4])[0]
    raise AssertionError(f"no section {number}")


class TestDecodesWhatEcCodesDecodes:
    @pytest.mark.parametrize("name", NAMES)
    def test_every_value_matches_the_reference(self, name):
        field = grib2.decode(message(name))
        ref = REFERENCE[name]
        assert len(field.values) == ref["Ni"] * ref["Nj"]
        assert sum(field.values) == pytest.approx(ref["sum"], abs=1e-3)
        assert min(field.values) == pytest.approx(ref["min"], abs=1e-5)
        assert max(field.values) == pytest.approx(ref["max"], abs=1e-5)
        for index, value in ref["points"].items():
            assert field.values[int(index)] == pytest.approx(value, abs=1e-5)

    def test_the_grid_runs_north_to_south_from_greenwich_in_whole_degrees(self):
        field = grib2.decode(message("c06f000-ugrd"))
        assert (field.ni, field.nj) == (360, 181)
        assert (field.la1, field.lo1, field.di, field.dj) == (90.0, 0.0, 1.0, 1.0)

    def test_it_says_which_wind_component_at_which_height(self):
        u, v = grib2.decode(message("c06f000-ugrd")), grib2.decode(message("c06f000-vgrd"))
        assert (u.component, v.component) == ("u", "v")
        assert u.height_m == v.height_m == 10

    def test_it_says_when_the_run_started_and_how_far_ahead_it_looks(self):
        analysis = grib2.decode(message("c00f000-ugrd"))
        forecast = grib2.decode(message("c06f006-vgrd"))
        assert analysis.run == datetime(2026, 11, 22, 0, tzinfo=UTC)
        assert analysis.forecast_hours == 0
        assert forecast.run == datetime(2026, 11, 22, 6, tzinfo=UTC)
        assert forecast.forecast_hours == 6
        assert forecast.valid == datetime(2026, 11, 22, 12, tzinfo=UTC)


class TestRefusesWhatItWasNotWrittenFor:
    def test_bytes_that_are_not_grib(self):
        with pytest.raises(grib2.Grib2Error):
            grib2.decode(b"<html>an error page</html>")

    def test_a_cut_message(self):
        buf = message("c06f000-ugrd")
        with pytest.raises(grib2.Grib2Error):
            grib2.decode(buf[: len(buf) // 2])

    def test_a_message_that_does_not_end_in_7777(self):
        buf = message("c06f000-ugrd")
        with pytest.raises(grib2.Grib2Error):
            grib2.decode(patched(buf, len(buf) - 4, b"7778"))

    def test_two_messages_in_one_answer(self):
        buf = message("c06f000-ugrd")
        with pytest.raises(grib2.Grib2Error):
            grib2.decode(buf + buf)

    def test_edition_1(self):
        with pytest.raises(grib2.Grib2Error):
            grib2.decode(patched(message("c06f000-ugrd"), 7, b"\x01"))

    def test_a_bitmap(self):
        buf = message("c06f000-ugrd")
        with pytest.raises(grib2.Grib2Error):
            grib2.decode(patched(buf, section_start(buf, 6) + 5, b"\x00"))

    def test_another_packing(self):
        buf = message("c06f000-ugrd")
        with pytest.raises(grib2.Grib2Error):
            grib2.decode(patched(buf, section_start(buf, 5) + 9, b"\x00\x00"))

    def test_a_spatial_differencing_of_order_3(self):
        buf = message("c06f000-ugrd")
        with pytest.raises(grib2.Grib2Error):
            grib2.decode(patched(buf, section_start(buf, 5) + 47, b"\x03"))

    def test_missing_values_in_the_groups(self):
        buf = message("c06f000-ugrd")
        with pytest.raises(grib2.Grib2Error):
            grib2.decode(patched(buf, section_start(buf, 5) + 22, b"\x01"))

    def test_another_grid(self):
        buf = message("c06f000-ugrd")
        with pytest.raises(grib2.Grib2Error):
            grib2.decode(patched(buf, section_start(buf, 3) + 12, b"\x00\x28"))

    def test_more_points_than_the_one_degree_grid(self):
        buf = message("c06f000-ugrd")
        at = section_start(buf, 3)
        with pytest.raises(grib2.Grib2Error):
            grib2.decode(patched(buf, at + 30, struct.pack(">I", 720)))

    def test_groups_that_do_not_add_up_to_the_points(self):
        buf = message("c06f000-ugrd")
        at = section_start(buf, 5)
        true_last = struct.unpack(">I", buf[at + 42:at + 46])[0]
        with pytest.raises(grib2.Grib2Error):
            grib2.decode(patched(buf, at + 42, struct.pack(">I", true_last + 1)))

    def test_groups_that_run_past_the_data(self):
        buf = message("c06f000-ugrd")
        at = section_start(buf, 5)
        with pytest.raises(grib2.Grib2Error):
            grib2.decode(patched(buf, at + 35, b"\x40"))  # every group 64 bits wider than written

    def test_a_field_other_than_wind(self):
        buf = message("c06f000-ugrd")
        with pytest.raises(grib2.Grib2Error):
            grib2.decode(patched(buf, section_start(buf, 4) + 10, b"\x00"))  # parameter 0: wind direction


class TestEveryGuard:
    """One field changed at a time, each to a value the reader was not written for."""

    @pytest.mark.parametrize(("section", "offset", "new", "why"), [
        (0, 6, b"\x0a", "an oceanographic product"),
        (1, 14, b"\x0d", "the run in month 13"),
        (3, 5, b"\x01", "a grid that is not defined in the message"),
        (3, 71, b"\x40", "scanned south to north"),
        (3, 46, struct.pack(">I", 91_000_000), "a first latitude of 91°"),
        (3, 63, struct.pack(">I", 0), "a step of 0°"),
        (4, 7, b"\x00\x08", "an average over time, not a forecast at a time"),
        (4, 17, b"\x00", "the forecast time in minutes"),
        (4, 22, b"\x01", "at the ground, not at a height above it"),
        (4, 18, struct.pack(">I", 999), "999 hours ahead"),
        (5, 5, struct.pack(">I", 65_159), "a point fewer than the grid"),
        (5, 48, b"\x00", "spatial differencing descriptors of no bytes"),
        (5, 31, struct.pack(">I", 0), "no groups"),
        (5, 36, b"\x40", "group widths written in 64 bits"),
        (5, 17, struct.pack(">H", 0x8000 | 40), "a decimal scale of -40"),
    ])
    def test_refused(self, section, offset, new, why):
        buf = message("c06f000-ugrd")
        at = 0 if section == 0 else section_start(buf, section)
        with pytest.raises(grib2.Grib2Error):
            grib2.decode(patched(buf, at + offset, new))

    def test_a_section_whose_length_runs_past_the_message(self):
        buf = message("c06f000-ugrd")
        with pytest.raises(grib2.Grib2Error):
            grib2.decode(patched(buf, section_start(buf, 4), struct.pack(">I", len(buf))))

    def test_a_section_missing(self):
        buf = message("c06f000-ugrd")
        at, end = section_start(buf, 6), section_start(buf, 7)
        cut = buf[:at] + buf[end:]
        with pytest.raises(grib2.Grib2Error):
            grib2.decode(cut[:8] + struct.pack(">Q", len(cut)) + cut[16:])

    def test_a_section_of_the_wrong_size(self):
        buf = message("c06f000-ugrd")
        at = section_start(buf, 4)
        with pytest.raises(grib2.Grib2Error):
            grib2.decode(patched(buf, at, struct.pack(">I", 35)))


class TestUndifferencing:
    """Spatial differencing written by hand and undone: the writer stores the first values as they are and every
    later one as its first (or second) difference, less the smallest such difference."""

    VALUES: ClassVar[list[int]] = [5, 9, 4, -3, -3, 12, 40, 7]

    @staticmethod
    def written(values: list[int], order: int) -> tuple[list[int], list[int], int]:
        if order == 1:
            later = [values[i] - values[i - 1] for i in range(1, len(values))]
        else:
            later = [values[i] - 2 * values[i - 1] + values[i - 2] for i in range(2, len(values))]
        minimum = min(later)
        stored = [0] * order + [d - minimum for d in later]
        return stored, values[:order], minimum

    @pytest.mark.parametrize("order", [1, 2])
    def test_round_trip(self, order):
        stored, firsts, minimum = self.written(self.VALUES, order)
        assert all(s >= 0 for s in stored)
        back = grib2._undifference(np.array(stored, dtype=np.int64), firsts, minimum)
        assert back.tolist() == self.VALUES
