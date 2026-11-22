"""A test-only GRIB2 writer for small wind fields in the one form eoatlas.feeds.grib2 reads (grid 3.0, product 4.0,
complex packing with spatial differencing 5.3, no bitmap), so tests can reach what real GFS messages never do: order
1, a group reference of no bits, a nonzero binary scale, tiny grids, and hostile values."""

from __future__ import annotations

import struct


def _sm(value: int, nbytes: int) -> bytes:
    """Sign and magnitude, as GRIB2 writes negative integers."""
    magnitude = abs(value)
    assert magnitude < 1 << (8 * nbytes - 1)
    return (magnitude | ((1 << (8 * nbytes - 1)) if value < 0 else 0)).to_bytes(nbytes, "big")


class _Writer:
    def __init__(self) -> None:
        self.bits: list[int] = []

    def put(self, value: int, width: int) -> None:
        assert 0 <= value < (1 << width) or (width == 0 and value == 0)
        self.bits.extend((value >> (width - 1 - i)) & 1 for i in range(width))

    def pad(self) -> None:
        self.bits.extend([0] * (-len(self.bits) % 8))

    def data(self) -> bytes:
        self.pad()
        return bytes(int("".join(map(str, self.bits[i:i + 8])), 2) for i in range(0, len(self.bits), 8))


def encode(values: list[int], *, ni: int, nj: int, order: int = 2, group: int = 4, reference: float = 0.0,
           binary_scale: int = 0, decimal_scale: int = 0, la1: float = 90.0, lo1: float = 0.0, di: float = 1.0,
           dj: float = 1.0, parameter: int = 2, run: tuple[int, int, int, int] = (2026, 11, 22, 6), hours: int = 0) -> bytes:
    """One message holding ``values`` (the packed integers, row by row from the north-west corner)."""
    n = len(values)
    assert n == ni * nj and order in (1, 2)
    if order == 1:
        later = [values[i] - values[i - 1] for i in range(1, n)]
    else:
        later = [values[i] - 2 * values[i - 1] + values[i - 2] for i in range(2, n)]
    minimum = min(later, default=0)
    stored = [0] * order + [d - minimum for d in later]
    groups = [stored[i:i + group] for i in range(0, n, group)]
    refs = [min(g) for g in groups]
    widths = [(max(g) - r).bit_length() for g, r in zip(groups, refs, strict=True)]
    ref_bits, width_bits = max(r.bit_length() for r in refs), max(w.bit_length() for w in widths)
    w = _Writer()
    for v in [*values[:order], minimum]:
        w.put(int.from_bytes(_sm(v, 2), "big"), 16)
    w.pad()
    for r in refs:
        w.put(r, ref_bits)
    w.pad()
    for width in widths:
        w.put(width, width_bits)
    w.pad()  # lengths: every group ``group`` long (no bits), the last one stated
    for g, r, width in zip(groups, refs, widths, strict=True):
        for v in g:
            w.put(v - r, width)
    s1 = struct.pack(">IBHHBBBHBBBBBBB", 21, 1, 7, 0, 2, 1, 1, run[0], run[1], run[2], run[3], 0, 0, 0, 1)
    micro = lambda deg: _sm(round(deg * 1e6), 4)  # noqa: E731
    la2, lo2 = la1 - (nj - 1) * dj, (lo1 + (ni - 1) * di) % 360
    s3 = (struct.pack(">IBBIBBH", 72, 3, 0, n, 0, 0, 0) + bytes([6]) + bytes(15) + struct.pack(">IIII", ni, nj, 0, 0xFFFFFFFF)
          + micro(la1) + micro(lo1) + bytes([48]) + micro(la2) + micro(lo2) + micro(di) + micro(dj) + bytes([0]))
    s4 = (struct.pack(">IBHH", 34, 4, 0, 0) + bytes([2, parameter, 2, 0, 96]) + struct.pack(">HB", 0, 0) + bytes([1])
          + struct.pack(">I", hours) + bytes([103, 0]) + struct.pack(">I", 10) + bytes([255, 0]) + struct.pack(">I", 0))
    s5 = (struct.pack(">IBIH", 49, 5, n, 3) + struct.pack(">f", reference) + _sm(binary_scale, 2) + _sm(decimal_scale, 2)
          + bytes([ref_bits, 0, 1, 0]) + struct.pack(">II", 0, 0) + struct.pack(">I", len(groups)) + bytes([0, width_bits])
          + struct.pack(">IB", group, 1) + struct.pack(">I", len(groups[-1])) + bytes([0, order, 2]))
    s6 = struct.pack(">IBB", 6, 6, 255)
    data = w.data()
    s7 = struct.pack(">IB", 5 + len(data), 7) + data
    body = s1 + s3 + s4 + s5 + s6 + s7
    assert (len(s1), len(s3), len(s4), len(s5)) == (21, 72, 34, 49)
    return b"GRIB" + bytes([0, 0, 0, 2]) + struct.pack(">Q", 16 + len(body) + 4) + body + b"7777"
