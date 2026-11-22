"""The GRIB2 reader for NOAA GFS's 10 m wind (fusion phase 5, stage 0).

The fixtures are four real messages from the 1° GFS on NOAA's open data bucket (22 Nov 2026: the 06Z analysis's u and
v, the 00Z analysis's u, the 06Z six-hour forecast's v). The values they must decode to were written down once by
ecCodes 2.50 in a scratch environment (tests/fixtures/gfs/reference.json); ecCodes is not a project dependency. Six
messages (these four, the 00Z v and the six-hour u) were once compared with ecCodes value by value, to 4e-15; four are
kept. Forms GFS never writes come from tests/grib2_encoder.py.
"""

from __future__ import annotations

import contextlib
import json
import struct
from datetime import UTC, datetime
from pathlib import Path
from typing import ClassVar

import numpy as np
import pytest

from eoatlas.feeds import grib2
from grib2_encoder import encode

FIXTURES = Path(__file__).parent / "fixtures" / "gfs"
REFERENCE = json.loads((FIXTURES / "reference.json").read_text())["messages"]
NAMES = sorted(REFERENCE)


def message(name: str) -> bytes:
    return (FIXTURES / f"{name}.grib2").read_bytes()


def patched(buf: bytes, at: int, new: bytes) -> bytes:
    return buf[:at] + new + buf[at + len(new):]


def split(buf: bytes) -> dict[int, bytes]:
    """The sections of a message by number, in the order written (a dict keeps insertion order)."""
    out, at = {}, 16
    while buf[at:at + 4] != b"7777":
        length = struct.unpack(">I", buf[at:at + 4])[0]
        out[buf[at + 4]] = buf[at:at + length]
        at += length
    return out


def with_length(section: bytes) -> bytes:
    return struct.pack(">I", len(section)) + section[4:]


def join(sections: dict[int, bytes], order: list[int] | None = None) -> bytes:
    body = b"".join(sections[n] for n in (order or list(sections)))
    return b"GRIB" + bytes([0, 0, 0, 2]) + struct.pack(">Q", 16 + len(body) + 4) + body + b"7777"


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

    def test_group_widths_beyond_32_bits(self):
        buf = message("c06f000-ugrd")
        at = section_start(buf, 5)
        with pytest.raises(grib2.Grib2Error):
            grib2.decode(patched(buf, at + 35, b"\x40"))  # every group 64 bits wider than written

    def test_groups_that_run_past_the_data(self):
        sections = split(message("c06f000-ugrd"))
        sections[7] = with_length(sections[7][:-100])
        with pytest.raises(grib2.Grib2Error, match="past the data"):
            grib2.decode(join(sections))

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


class TestTheLayout:
    def test_a_section_1_too_short_to_hold_the_run(self):
        sections = split(message("c06f000-ugrd"))
        sections[1] = with_length(sections[1][:10])
        with pytest.raises(grib2.Grib2Error):
            grib2.decode(join(sections))

    def test_a_section_6_too_short_to_say_whether_there_is_a_bitmap(self):
        sections = split(message("c06f000-ugrd"))
        sections[6] = with_length(sections[6][:5])
        with pytest.raises(grib2.Grib2Error):
            grib2.decode(join(sections))

    def test_sections_out_of_order(self):
        sections = split(message("c06f000-ugrd"))
        with pytest.raises(grib2.Grib2Error):
            grib2.decode(join(sections, [1, 4, 3, 5, 6, 7]))

    def test_bytes_left_over_after_the_last_group(self):
        sections = split(message("c06f000-ugrd"))
        sections[7] = with_length(sections[7] + b"\x00\x00")
        with pytest.raises(grib2.Grib2Error):
            grib2.decode(join(sections))

    def test_an_answer_larger_than_any_wind_message(self):
        big = b"GRIB" + bytes([0, 0, 0, 2]) + struct.pack(">Q", grib2.MAX_MESSAGE_BYTES + 1)
        with pytest.raises(grib2.Grib2Error, match="larger"):
            grib2.decode(big + bytes(grib2.MAX_MESSAGE_BYTES + 1 - len(big)))

    def test_a_grid_whose_last_point_disagrees_with_its_steps(self):
        buf = message("c06f000-ugrd")
        at = section_start(buf, 3)
        with pytest.raises(grib2.Grib2Error, match="last point"):
            grib2.decode(patched(buf, at + 63, struct.pack(">I", 2_000_000)))  # 2° steps over 360 x 181 points


VALUES = [3, 5, 9, 9, 9, -4, 0, 7, 2, 2, 2, 2]


class TestSyntheticMessages:
    """Forms GFS's own messages never take, written by tests/grib2_encoder.py."""

    @pytest.mark.parametrize("order", [1, 2])
    def test_both_orders_of_differencing(self, order):
        field = grib2.decode(encode(VALUES, ni=4, nj=3, order=order))
        assert [round(v) for v in field.values] == VALUES
        assert (field.ni, field.nj, field.la1, field.lo1) == (4, 3, 90.0, 0.0)

    def test_a_flat_field_packs_into_groups_of_no_bits(self):
        field = grib2.decode(encode([7] * 12, ni=4, nj=3))
        assert field.values == (7.0,) * 12

    def test_the_reference_and_both_scales(self):
        field = grib2.decode(encode([1, 2, 3, 4, 5, 6], ni=3, nj=2, reference=5.0, binary_scale=1, decimal_scale=1))
        assert field.values == pytest.approx([0.7, 0.9, 1.1, 1.3, 1.5, 1.7])

    def test_a_grid_of_fewer_points_than_its_differencing_order(self):
        with pytest.raises(grib2.Grib2Error):
            grib2.decode(one_point_order_2())

    def test_values_no_wind_has(self):
        with pytest.raises(grib2.Grib2Error, match="not a wind"):
            grib2.decode(encode([0, 2_000, 0, 0, 0, 0], ni=3, nj=2, decimal_scale=1))  # 200 m/s

    def test_sums_too_large_to_undo_exactly(self):
        """Second differences of up to 32 bits each, as the format allows: undone, the values pass 2^52, past
        which a float64 no longer holds every integer (and the sums would soon leave int64)."""
        n, top = 3000, (1 << 32) - 1
        values = [0, 0]
        for i in range(2, n):
            values.append((top if i % 2 else 0) + 2 * values[-1] - values[-2])
        with pytest.raises(grib2.Grib2Error, match="too large"):
            grib2.decode(encode(values, ni=n, nj=1))


def one_point_order_2() -> bytes:
    """A one-point grid that says its differences are of order 2 (the writer cannot make one: it needs two values)."""
    sections = split(encode([3, 5], ni=2, nj=1, order=2))
    s3, s5 = sections[3], sections[5]
    sections[3] = s3[:6] + struct.pack(">I", 1) + s3[10:30] + struct.pack(">II", 1, 1) + s3[38:]
    sections[5] = s5[:5] + struct.pack(">I", 1) + s5[9:]
    return join(sections)


class TestFuzz:
    """Every header byte of a small message set to a few values, every bit of its data flipped, every length cut:
    the reader gives a field or refuses, and never fails another way."""

    BASE = encode([3, 5, 9, 9, 9, -4, 0, 7, 2, 2, 2, 2, 1, 1, 0, -1, -1, 4, 6, 6], ni=5, nj=4)

    def _read(self, buf: bytes) -> None:
        with contextlib.suppress(grib2.Grib2Error):  # refusing is fine; any other exception fails the test
            grib2.decode(buf)

    def test_headers(self):
        sections = split(self.BASE)
        for number in (1, 3, 4, 5, 6):
            start = section_start(self.BASE, number)
            for offset in range(len(sections[number])):
                for value in (0x00, 0x01, 0x7F, 0x80, 0xFF):
                    self._read(patched(self.BASE, start + offset, bytes([value])))

    def test_data_bits(self):
        start = section_start(self.BASE, 7) + 5
        for at in range(start, len(self.BASE) - 4):
            for bit in range(8):
                self._read(patched(self.BASE, at, bytes([self.BASE[at] ^ (1 << bit)])))

    def test_cuts(self):
        for end in range(len(self.BASE)):
            self._read(self.BASE[:end])
