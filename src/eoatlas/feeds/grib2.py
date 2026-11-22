"""A GRIB2 reader for exactly one kind of message: NOAA GFS's 1° wind 10 m above the ground (fusion phase 5).

GRIB2 is a general format, and a general reader is a large native library parsing bytes from outside. This reads only
what the wind job asks for, the form GFS writes it in on NOAA's open data bucket, and refuses everything else:

- one GRIB edition 2 message, its stated length the answer's length, ending in "7777";
- grid template 3.0 (a regular latitude-longitude grid) of at most ``MAX_POINTS``, scanned west to east, north to
  south;
- product template 4.0 for the u or v wind component (discipline 0, category 2, parameter 2 or 3) at a height above
  the ground;
- data template 5.3 (complex packing with spatial differencing of order 1 or 2, no missing values) and no bitmap.

The unpacking follows the WMO's GRIB2 tables (Code Table 5.0, Template 5.3 and Template 7.3), the same steps NCEP's
g2clib takes. It was checked against ecCodes on real messages (tests/test_feeds_grib2.py).
"""

from __future__ import annotations

import struct
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import numpy as np

MAX_POINTS = 360 * 181
#: GRIB2 product discipline 0 (meteorological), category 2 (momentum): parameter 2 is u, 3 is v.
COMPONENTS = {2: "u", 3: "v"}
HEIGHT_ABOVE_GROUND = 103
MAX_GROUP_BITS = 32
#: One 1° wind message is about 78 kB; the job refuses answers over this, and so does the reader.
MAX_MESSAGE_BYTES = 512 * 1024
#: No wind at 10 m has come near this (m/s); a larger value means the bytes are not what they claim.
MAX_WIND_MS = 150
#: Past 2^52 a float64 no longer holds every integer, and the running sums near int64's limit.
_MAX_EXACT = 2**52
_ORDER = [1, 3, 4, 5, 6, 7]
#: Sections whose length is fixed in this form, and the two that only have a least length (1 may carry reserved
#: bytes; 7 is the data).
_SECTION_LENGTHS = {3: 72, 4: 34, 5: 49, 6: 6}
_SECTION_LEAST = {1: 21, 7: 6}


class Grib2Error(ValueError):
    """The bytes are not the one kind of GRIB2 message this reads."""


@dataclass(frozen=True)
class Field:
    component: str
    height_m: int
    run: datetime
    forecast_hours: int
    ni: int
    nj: int
    la1: float
    lo1: float
    di: float
    dj: float
    values: tuple[float, ...]

    @property
    def valid(self) -> datetime:
        return self.run + timedelta(hours=self.forecast_hours)


def _signed(raw: bytes) -> int:
    """GRIB2 writes negative integers as a sign bit and a magnitude, not in two's complement."""
    value = int.from_bytes(raw, "big")
    sign = 1 << (8 * len(raw) - 1)
    return -(value & (sign - 1)) if value & sign else value


def _sections(buf: bytes) -> dict[int, bytes]:
    if len(buf) < 16 or buf[:4] != b"GRIB":
        raise Grib2Error("not a GRIB message")
    if buf[7] != 2:
        raise Grib2Error(f"GRIB edition {buf[7]}, not 2")
    if buf[6] != 0:
        raise Grib2Error(f"discipline {buf[6]}, not meteorological")
    if struct.unpack(">Q", buf[8:16])[0] != len(buf) or buf[-4:] != b"7777":
        raise Grib2Error("the message's length disagrees with the answer, or it does not end in 7777")
    found: dict[int, bytes] = {}
    order: list[int] = []
    at = 16
    while at < len(buf) - 4:
        if at + 5 > len(buf) - 4:
            raise Grib2Error("a section runs past the end")
        length, number = struct.unpack(">I", buf[at:at + 4])[0], buf[at + 4]
        if length < 5 or at + length > len(buf) - 4 or number in found or not 1 <= number <= 7:
            raise Grib2Error("the sections are not laid out as one message")
        found[number] = buf[at:at + length]
        order.append(number)
        at += length
    if at != len(buf) - 4 or order != _ORDER:
        raise Grib2Error("the message does not hold exactly one field, its sections in order")
    for number, length in _SECTION_LENGTHS.items():
        if len(found[number]) != length:
            raise Grib2Error(f"section {number} is {len(found[number])} bytes, not {length}")
    for number, least in _SECTION_LEAST.items():
        if len(found[number]) < least:
            raise Grib2Error(f"section {number} is {len(found[number])} bytes, fewer than {least}")
    return found


def _run(s1: bytes) -> datetime:
    year, month, day, hour, minute, second = struct.unpack(">HBBBBB", s1[12:19])
    try:
        return datetime(year, month, day, hour, minute, second, tzinfo=UTC)
    except ValueError as exc:
        raise Grib2Error("the run's time is not a date") from exc


def _grid(s3: bytes) -> tuple[int, int, float, float, float, float]:
    points, template = struct.unpack(">I", s3[6:10])[0], struct.unpack(">H", s3[12:14])[0]
    if s3[5] != 0 or template != 0 or s3[10] != 0:
        raise Grib2Error(f"grid template 3.{template} (source {s3[5]}), not a regular latitude-longitude grid")
    ni, nj = struct.unpack(">II", s3[30:38])
    if ni * nj != points or not 0 < points <= MAX_POINTS:
        raise Grib2Error(f"a {ni} x {nj} grid of {points} points")
    if s3[71] != 0:
        raise Grib2Error("not scanned west to east, north to south")
    micro = 1e-6
    la1, lo1 = _signed(s3[46:50]) * micro, _signed(s3[50:54]) * micro
    di, dj = _signed(s3[63:67]) * micro, _signed(s3[67:71]) * micro
    if not (-90 <= la1 <= 90 and -360 <= lo1 <= 360 and 0 < di <= 10 and 0 < dj <= 10):
        raise Grib2Error("the grid's corner or steps are out of range")
    la2, lo2 = _signed(s3[55:59]) * micro, _signed(s3[59:63]) * micro
    tolerance = 1e-3
    if abs(la2 - (la1 - (nj - 1) * dj)) > tolerance or abs((lo2 - (lo1 + (ni - 1) * di) + 180) % 360 - 180) > tolerance:
        raise Grib2Error("the grid's last point disagrees with its first point and steps")
    return ni, nj, la1, lo1, di, dj


def _product(s4: bytes) -> tuple[str, int, int]:
    if struct.unpack(">H", s4[7:9])[0] != 0:
        raise Grib2Error("product template other than 4.0")
    category, parameter = s4[9], s4[10]
    if category != 2 or parameter not in COMPONENTS:
        raise Grib2Error(f"parameter {category}.{parameter}, not a wind component")
    if s4[17] != 1:
        raise Grib2Error("the forecast time is not in hours")
    hours = struct.unpack(">I", s4[18:22])[0]
    if s4[22] != HEIGHT_ABOVE_GROUND or s4[23] != 0:
        raise Grib2Error("not at a height above the ground")
    height = struct.unpack(">I", s4[24:28])[0]
    if hours > 384 or height > 1000:
        raise Grib2Error("forecast time or height out of range")
    return COMPONENTS[parameter], height, hours


@dataclass(frozen=True)
class _Packing:
    points: int
    reference: float
    binary_scale: int
    decimal_scale: int
    ref_bits: int
    groups: int
    width_ref: int
    width_bits: int
    length_ref: int
    length_step: int
    last_length: int
    length_bits: int
    order: int
    extra_octets: int


def _packing(s5: bytes, points: int) -> _Packing:
    if struct.unpack(">I", s5[5:9])[0] != points:
        raise Grib2Error("the packing's count disagrees with the grid")
    if struct.unpack(">H", s5[9:11])[0] != 3:
        raise Grib2Error("data template other than 5.3 (complex packing with spatial differencing)")
    if s5[22] != 0:
        raise Grib2Error("missing values inside the groups")
    p = _Packing(
        points=points,
        reference=struct.unpack(">f", s5[11:15])[0],
        binary_scale=_signed(s5[15:17]),
        decimal_scale=_signed(s5[17:19]),
        ref_bits=s5[19],
        groups=struct.unpack(">I", s5[31:35])[0],
        width_ref=s5[35],
        width_bits=s5[36],
        length_ref=struct.unpack(">I", s5[37:41])[0],
        length_step=s5[41],
        last_length=struct.unpack(">I", s5[42:46])[0],
        length_bits=s5[46],
        order=s5[47],
        extra_octets=s5[48],
    )
    if p.order not in (1, 2) or not 1 <= p.extra_octets <= 4 or points <= p.order:
        raise Grib2Error(f"spatial differencing of order {p.order} with {p.extra_octets}-byte descriptors")
    if not 0 < p.groups <= points or max(p.ref_bits, p.width_bits, p.length_bits) > MAX_GROUP_BITS:
        raise Grib2Error("group counts or widths out of range")
    if not np.isfinite(p.reference) or abs(p.binary_scale) > 64 or abs(p.decimal_scale) > 16:
        raise Grib2Error("scales out of range")
    return p


class _Bits:
    """Reads unsigned big-endian fields of any width from a bit string, refusing to read past its end."""

    def __init__(self, data: bytes) -> None:
        self.bits = np.unpackbits(np.frombuffer(data, dtype=np.uint8))
        self.at = 0

    def take(self, count: int, width: int) -> np.ndarray:
        if width == 0:
            return np.zeros(count, dtype=np.int64)
        end = self.at + count * width
        if end > self.bits.size:
            raise Grib2Error("the groups run past the data")
        chunk = self.bits[self.at:end].reshape(count, width).astype(np.int64)
        self.at = end
        return chunk @ (np.int64(1) << np.arange(width - 1, -1, -1, dtype=np.int64))

    def to_byte(self) -> None:
        self.at += -self.at % 8

    def signed(self, width: int) -> int:
        sign, magnitude = int(self.take(1, 1)[0]), int(self.take(1, width - 1)[0])
        return -magnitude if sign else magnitude


def _unpack(s7: bytes, p: _Packing) -> np.ndarray:
    bits = _Bits(s7[5:])
    descriptor_bits = 8 * p.extra_octets
    firsts = [bits.signed(descriptor_bits) for _ in range(p.order)]
    minimum = bits.signed(descriptor_bits)
    bits.to_byte()
    refs = bits.take(p.groups, p.ref_bits)
    bits.to_byte()
    widths = bits.take(p.groups, p.width_bits) + p.width_ref
    bits.to_byte()
    lengths = bits.take(p.groups, p.length_bits) * p.length_step + p.length_ref
    bits.to_byte()
    lengths[-1] = p.last_length
    if int(lengths.sum()) != p.points:
        raise Grib2Error("the groups do not add up to the grid's points")
    if (widths > MAX_GROUP_BITS).any() or int((widths * lengths).sum()) > bits.bits.size - bits.at:
        raise Grib2Error("the groups run past the data")
    values = np.empty(p.points, dtype=np.int64)
    at = 0
    for ref, width, length in zip(refs.tolist(), widths.tolist(), lengths.tolist(), strict=True):
        values[at:at + length] = bits.take(length, width) + ref
        at += length
    if bits.bits.size - bits.at >= 8:
        raise Grib2Error("bytes left over after the last group")
    return _undifference(values, firsts, minimum)


def _undifference(d: np.ndarray, firsts: list[int], minimum: int) -> np.ndarray:
    """Undoes spatial differencing. The first ``order`` values are stored as they are; every later one as its
    difference (order 1) or second difference (order 2) less the overall minimum. Order 1: the values are the running
    sum. Order 2: the first differences are the running sum of the second ones, and the values the running sum of
    those."""
    order = len(firsts)
    out = d.copy()
    out[order:] += minimum
    out[:order] = firsts
    if order == 1:
        return _exact(out, np.cumsum)
    steps = np.empty(out.size - 1, dtype=np.int64)
    steps[0] = out[1] - out[0]
    steps[1:] = out[2:]
    return np.concatenate(([out[0]], out[0] + _exact(steps, lambda a: np.cumsum(np.cumsum(a)))))


def _exact(a: np.ndarray, sums) -> np.ndarray:
    """``sums`` of ``a`` in int64, once the same sums in float64 show they stay where int64 is exact."""
    with np.errstate(over="ignore", invalid="ignore"):
        guess = sums(a.astype(np.float64))
    if a.size and not (np.isfinite(guess).all() and float(np.abs(guess).max()) < _MAX_EXACT):
        raise Grib2Error("the values are too large to undo the differencing exactly")
    return sums(a)


def decode(buf: bytes) -> Field:
    """The one wind field in ``buf``; Grib2Error for anything else."""
    if len(buf) > MAX_MESSAGE_BYTES:
        raise Grib2Error(f"{len(buf)} bytes, larger than any 1° wind message")
    s = _sections(buf)
    if s[6][5] != 255:
        raise Grib2Error("a bitmap: some points have no value")
    ni, nj, la1, lo1, di, dj = _grid(s[3])
    component, height, hours = _product(s[4])
    p = _packing(s[5], ni * nj)
    integers = _unpack(s[7], p)
    scaled = (p.reference + integers.astype(np.float64) * 2.0 ** p.binary_scale) / 10.0 ** p.decimal_scale
    if not np.isfinite(scaled).all() or float(np.abs(scaled).max()) > MAX_WIND_MS:
        raise Grib2Error(f"values beyond {MAX_WIND_MS} m/s: not a wind 10 m above the ground")
    return Field(component=component, height_m=height, run=_run(s[1]), forecast_hours=hours,
                 ni=ni, nj=nj, la1=la1, lo1=lo1, di=di, dj=dj, values=tuple(scaled.tolist()))
