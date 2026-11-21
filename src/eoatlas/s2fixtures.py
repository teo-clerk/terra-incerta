"""Fixtures for the in-browser Sentinel-2 reader (web/src/sentinel2), made with libraries independent of it.

The browser reads Sentinel-2 L2A cloud-optimised GeoTIFFs itself: it parses their headers, inflates their tiles and
projects them from UTM. Each of those steps is checked against something it did not write:

- ``utm`` (offline): reference UTM coordinates from pyproj (PROJ), for the browser's Krüger series.
- ``cogs`` (offline): small COGs in exactly the layout GDAL writes for Earth Search (IFDs first, the coarsest
  overview's tiles first, a 4-byte size before each tile and its last 4 bytes repeated after it), with planted
  values, for the end-to-end tests.
- ``oracle`` (NETWORK): the first 16 kB and one small tile of three real files, with histograms decoded here by
  zlib and numpy, so the browser's reader is held to GDAL's own bytes.

``eoatlas-s2fixtures utm|cogs|oracle`` writes under ``web/src/sentinel2/fixtures`` and ``web/e2e/fixtures/s2``.
"""

from __future__ import annotations

import argparse
import logging
import struct
import zlib
from collections.abc import Sequence
from dataclasses import dataclass
from importlib.metadata import version
from pathlib import Path

import numpy as np
from pyproj import Transformer

from eoatlas.naturalearth import client as http_client
from eoatlas.naturalearth import write_json_atomic

log = logging.getLogger("eoatlas.s2fixtures")

ROOT = Path(__file__).resolve().parents[2]
UNIT_DIR = ROOT / "web" / "src" / "sentinel2" / "fixtures"
E2E_DIR = ROOT / "web" / "e2e" / "fixtures" / "s2"

# TIFF tags this layout uses.
NEW_SUBFILE, WIDTH, HEIGHT, BITS, COMPRESSION, PHOTOMETRIC = 254, 256, 257, 258, 259, 262
SAMPLES, PLANAR, PREDICTOR, TILE_W, TILE_H, TILE_OFFSETS, TILE_COUNTS = 277, 284, 317, 322, 323, 324, 325
SAMPLE_FORMAT, GDAL_NODATA = 339, 42113
SHORT, LONG, ASCII = 3, 4, 2
DEFLATE = 8
HEADER_BYTES = 16_384
GHOST = (
    b"GDAL_STRUCTURAL_METADATA_SIZE=000174 bytes\nLAYOUT=IFDS_BEFORE_DATA\nBLOCK_ORDER=ROW_MAJOR\n"
    b"BLOCK_LEADER=SIZE_AS_UINT4\nBLOCK_TRAILER=LAST_4_BYTES_REPEATED\nKNOWN_INCOMPATIBLE_EDITION=NO\n "
)

# ---------------------------------------------------------------------------------------------- UTM


def _zone_cm(epsg: int) -> float:
    return (epsg % 100 - 1) * 6 - 180 + 3


# (lat, lon, EPSG): Rome; ESRIN read in its western neighbour's zone (an Earth Search tile does this); Rondônia;
# both sides of the antimeridian at Taveuni, each also read in the zone across it (a pass joined over the date
# line does this); Svalbard; Bergen in zone 32 (Norway's exception, 3.7° from the central meridian); the equator
# and just south of it; a point 1° beyond zone 33's eastern edge; Cape Town.
UTM_POINTS: tuple[tuple[float, float, int], ...] = (
    (41.9, 12.5, 32633),
    (41.83, 12.67, 32632),
    (-10.9, -62.0, 32720),
    (-16.8, 179.9, 32760),
    (-16.8, -179.95, 32701),
    (-16.8, -179.95, 32760),
    (-16.8, 179.9, 32701),
    (78.2, 15.6, 32633),
    (60.4, 5.3, 32632),
    (0.0, 9.0, 32632),
    (-0.0001, 9.0, 32732),
    (40.0, 19.0, 32633),
    (-33.9, 18.4, 32734),
    (45.0, 7.0, 32632),
)


def utm_vectors() -> list[dict[str, float | int]]:
    """Reference projections from pyproj, for the browser's UTM forward and inverse."""
    out: list[dict[str, float | int]] = []
    for lat, lon, epsg in UTM_POINTS:
        e, n = Transformer.from_crs(4326, epsg, always_xy=True).transform(lon, lat)
        out.append({"lat": lat, "lon": lon, "epsg": epsg, "zone_cm": _zone_cm(epsg), "e": e, "n": n})
    return out


def write_utm_vectors(path: Path) -> None:
    source = f"pyproj {version('pyproj')}: EPSG:4326 to EPSG:326zz/327zz, always_xy"
    write_json_atomic(path, {"source": source, "points": utm_vectors()})


# ---------------------------------------------------------------------------------------------- COG writing


def undo_predictor(arr: np.ndarray) -> np.ndarray:
    """Undoes TIFF predictor 2 on (rows, cols, samples): each value is the sum along its row, per sample, modulo the
    sample size (numpy's cumsum in the array's own unsigned type wraps exactly so)."""
    return np.cumsum(arr, axis=1, dtype=arr.dtype)


def _apply_predictor(arr: np.ndarray) -> np.ndarray:
    out = arr.copy()
    out[:, 1:] = arr[:, 1:] - arr[:, :-1]  # unsigned subtraction wraps
    return out


def _tiles(level: np.ndarray, tile: int) -> list[bytes]:
    rows, cols = -(-level.shape[0] // tile), -(-level.shape[1] // tile)
    padded = np.zeros((rows * tile, cols * tile, level.shape[2]), dtype=level.dtype)
    padded[: level.shape[0], : level.shape[1]] = level
    out = []
    for r in range(rows):
        for c in range(cols):
            block = padded[r * tile : (r + 1) * tile, c * tile : (c + 1) * tile]
            out.append(zlib.compress(_apply_predictor(block).astype(block.dtype.newbyteorder("<")).tobytes(), 6))
    return out


def _entry(tag: int, typ: int, values: Sequence[int] | bytes) -> tuple[int, int, int, bytes]:
    if typ == ASCII:
        payload = bytes(values) if isinstance(values, bytes) else b""
        return tag, typ, len(payload), payload
    fmt = "H" if typ == SHORT else "I"
    return tag, typ, len(values), struct.pack(f"<{len(values)}{fmt}", *values)


def write_cog(levels: Sequence[np.ndarray], tiles: Sequence[int], nodata: int = 0) -> bytes:
    """A little-endian classic TIFF in GDAL's COG layout, deflate with predictor 2. ``levels`` are (rows, cols,
    samples) arrays, full resolution first; ``tiles`` the square tile size of each."""
    blocks = [_tiles(lv, t) for lv, t in zip(levels, tiles, strict=True)]

    def ifd_entries(i: int, offsets: Sequence[int]) -> list[tuple[int, int, int, bytes]]:
        lv = levels[i]
        spp, bits = lv.shape[2], lv.dtype.itemsize * 8
        entries = [] if i == 0 else [_entry(NEW_SUBFILE, LONG, [1])]
        entries += [
            _entry(WIDTH, LONG, [lv.shape[1]]),
            _entry(HEIGHT, LONG, [lv.shape[0]]),
            _entry(BITS, SHORT, [bits] * spp),
            _entry(COMPRESSION, SHORT, [DEFLATE]),
            _entry(PHOTOMETRIC, SHORT, [2 if spp == 3 else 1]),
            _entry(SAMPLES, SHORT, [spp]),
            _entry(PLANAR, SHORT, [1]),
            _entry(PREDICTOR, SHORT, [2]),
            _entry(TILE_W, SHORT, [tiles[i]]),
            _entry(TILE_H, SHORT, [tiles[i]]),
            _entry(TILE_OFFSETS, LONG, offsets),
            _entry(TILE_COUNTS, LONG, [len(b) for b in blocks[i]]),
            _entry(SAMPLE_FORMAT, SHORT, [1] * spp),
            _entry(GDAL_NODATA, ASCII, f"{nodata}\0".encode()),
        ]
        return entries

    def ifd_size(entries: list[tuple[int, int, int, bytes]]) -> int:
        external = sum(len(p) + (len(p) & 1) for _, _, _, p in entries if len(p) > 4)
        return 2 + 12 * len(entries) + 4 + external

    placeholder = [[0] * len(b) for b in blocks]
    sizes = [ifd_size(ifd_entries(i, placeholder[i])) for i in range(len(levels))]
    data_start = 8 + len(GHOST) + sum(sizes)
    # Data: the coarsest overview first, each tile as [uint32 size][tile][its last 4 bytes].
    offsets: list[list[int]] = [[] for _ in levels]
    cursor = data_start
    for i in reversed(range(len(levels))):
        for b in blocks[i]:
            offsets[i].append(cursor + 4)
            cursor += 4 + len(b) + 4
    out = bytearray(b"II" + struct.pack("<HI", 42, 8 + len(GHOST)) + GHOST)
    for i in range(len(levels)):
        start = len(out)
        entries = ifd_entries(i, offsets[i])
        ext_at = start + 2 + 12 * len(entries) + 4
        body, external = bytearray(struct.pack("<H", len(entries))), bytearray()
        for tag, typ, count, payload in entries:
            if len(payload) > 4:
                body += struct.pack("<HHII", tag, typ, count, ext_at + len(external))
                external += payload + (b"\0" if len(payload) & 1 else b"")
            else:
                body += struct.pack("<HHI", tag, typ, count) + payload.ljust(4, b"\0")
        nxt = start + sizes[i] if i + 1 < len(levels) else 0
        out += body + struct.pack("<I", nxt) + external
    assert len(out) == data_start, (len(out), data_start)
    for i in reversed(range(len(levels))):
        for b in blocks[i]:
            out += struct.pack("<I", len(b)) + b + b[-4:]
    return bytes(out)


# ---------------------------------------------------------------------------------------------- COG reading


@dataclass(frozen=True)
class Level:
    width: int
    height: int
    tile: int
    samples: int
    bits: int
    predictor: int
    offsets: tuple[int, ...]
    counts: tuple[int, ...]


@dataclass(frozen=True)
class Cog:
    levels: tuple[Level, ...]
    header_end: int
    nodata: str | None


def _values(data: bytes, typ: int, count: int, raw: bytes) -> tuple[int, ...] | bytes:
    size = {SHORT: 2, LONG: 4, ASCII: 1}[typ]
    payload = raw[: size * count] if size * count <= 4 else data[(o := struct.unpack("<I", raw)[0]) : o + size * count]
    if typ == ASCII:
        return payload
    return struct.unpack(f"<{count}{'H' if typ == SHORT else 'I'}", payload)


def read_cog(data: bytes) -> Cog:
    """Parses a little-endian classic TIFF's image directories; enough of the format to check the writer and to
    decode real Earth Search headers."""
    if data[:4] != b"II*\0":
        raise ValueError("not a little-endian classic TIFF")
    off = struct.unpack("<I", data[4:8])[0]
    levels, header_end, nodata = [], 0, None
    while off:
        count = struct.unpack("<H", data[off : off + 2])[0]
        tags: dict[int, tuple[int, ...] | bytes] = {}
        for i in range(count):
            tag, typ, n = struct.unpack("<HHI", data[off + 2 + 12 * i : off + 10 + 12 * i])
            raw = data[off + 10 + 12 * i : off + 14 + 12 * i]
            if typ in (SHORT, LONG, ASCII):
                tags[tag] = _values(data, typ, n, raw)
                if {SHORT: 2, LONG: 4, ASCII: 1}[typ] * n > 4:
                    header_end = max(header_end, struct.unpack("<I", raw)[0] + {SHORT: 2, LONG: 4, ASCII: 1}[typ] * n)
        header_end = max(header_end, off + 2 + 12 * count + 4)
        if isinstance(tags.get(GDAL_NODATA), bytes):
            nodata = tags[GDAL_NODATA].rstrip(b"\0").decode()  # type: ignore[union-attr]
        levels.append(
            Level(
                width=tags[WIDTH][0],  # type: ignore[index]
                height=tags[HEIGHT][0],  # type: ignore[index]
                tile=tags[TILE_W][0],  # type: ignore[index]
                samples=tags.get(SAMPLES, (1,))[0],  # type: ignore[index]
                bits=tags[BITS][0],  # type: ignore[index]
                predictor=tags.get(PREDICTOR, (1,))[0],  # type: ignore[index]
                offsets=tuple(tags[TILE_OFFSETS]),  # type: ignore[arg-type]
                counts=tuple(tags[TILE_COUNTS]),  # type: ignore[arg-type]
            )
        )
        off = struct.unpack("<I", data[off + 2 + 12 * count : off + 6 + 12 * count])[0]
    return Cog(levels=tuple(levels), header_end=header_end, nodata=nodata)


def decode_tile(block: bytes, level: Level) -> np.ndarray:
    """One tile: inflated by zlib and un-differenced by numpy, as (tile, tile, samples)."""
    dtype = np.dtype("<u2") if level.bits == 16 else np.dtype("u1")
    arr = np.frombuffer(zlib.decompress(block), dtype=dtype).reshape(level.tile, level.tile, level.samples)
    return undo_predictor(arr) if level.predictor == 2 else arr


def read_level(data: bytes, level: Level) -> np.ndarray:
    cols = -(-level.width // level.tile)
    rows = -(-level.height // level.tile)
    out = np.zeros((rows * level.tile, cols * level.tile, level.samples), dtype=np.uint16 if level.bits == 16 else np.uint8)
    for i, (o, c) in enumerate(zip(level.offsets, level.counts, strict=True)):
        r, k = divmod(i, cols)
        out[r * level.tile : (r + 1) * level.tile, k * level.tile : (k + 1) * level.tile] = decode_tile(data[o : o + c], level)
    return out[: level.height, : level.width]


def histogram(arr: np.ndarray) -> dict[str, int]:
    values, counts = np.unique(arr, return_counts=True)
    return {str(int(v)): int(c) for v, c in zip(values, counts, strict=True)}


# ---------------------------------------------------------------------------------------------- the oracle

ORACLE_ITEM = (
    "https://e84-earth-search-sentinel-data.s3.us-west-2.amazonaws.com/sentinel-2-c1-l2a/33/T/TG/2026/10/"
    "S2C_T33TTG_20261031T100136_L2A"
)
ORACLE_ASSETS = ("SCL", "B12", "TCI")
USER_AGENT = "eoatlas-s2fixtures/0.1"


def write_oracle(out_dir: Path) -> None:
    """NETWORK: the first 16 kB and the smallest tile of the coarsest overview of three real files, with the
    tile's histogram as decoded here."""
    out_dir.mkdir(parents=True, exist_ok=True)
    summary = {"item": ORACLE_ITEM.rsplit("/", 1)[-1], "files": {}}
    with http_client(USER_AGENT) as http:
        for name in ORACLE_ASSETS:
            url = f"{ORACLE_ITEM}/{name}.tif"
            head = http.get(url, headers={"Range": f"bytes=0-{HEADER_BYTES - 1}"})
            head.raise_for_status()
            cog = read_cog(head.content)
            level_index = len(cog.levels) - 1
            level = cog.levels[level_index]
            tile_index = min(range(len(level.counts)), key=lambda i: level.counts[i])
            o, c = level.offsets[tile_index], level.counts[tile_index]
            tile = http.get(url, headers={"Range": f"bytes={o}-{o + c - 1}"})
            tile.raise_for_status()
            (out_dir / f"{name}.head.bin").write_bytes(head.content)
            (out_dir / f"{name}.tile.bin").write_bytes(tile.content)
            decoded = decode_tile(tile.content, level)
            summary["files"][name] = {
                "level": level_index,
                "tile": tile_index,
                "offset": o,
                "count": c,
                "header_end": cog.header_end,
                "widths": [lv.width for lv in cog.levels],
                "histogram": histogram(decoded),
            }
            log.info("%s: level %d tile %d, %d bytes", name, level_index, tile_index, c)
    write_json_atomic(out_dir / "oracle.json", summary)


# ---------------------------------------------------------------------------------------------- CLI


# --------------------------------------------------------------------------------------------- end-to-end scene

#: The end-to-end tests open Rome from the search box (web/public/data/places.json).
SCENE_CENTRE = (41.898, 12.481)
SCENE_EPSG = 32633
SCENE_HALF_M = 20_480
#: True colour by quadrant around the centre, so a test can tell north from south and east from west on screen.
QUADRANTS = {"nw": (220, 40, 40), "ne": (40, 200, 60), "sw": (40, 60, 220), "se": (230, 210, 40)}
CLOUD, GROUND = 9, 4
#: A cloud over the clear scene, in metres east and north of the centre: about 4 % of the 20 km view.
CLOUD_BOX_M = (5_000, 9_000, 5_000, 9_000)
#: Planted surface reflectance by quadrant, as Earth Search stores it (DN = (reflectance + 0.1) / 0.0001): vegetated
#: (NDVI 0.8), bare ground (NDVI 0.1), open water (NDVI -0.3) and a fresh burn scar (bright in shortwave infrared,
#: dark in near-infrared).
REFLECTANCE = {
    "nw": {"red": 0.05, "nir": 0.45, "nir08": 0.35, "swir22": 0.08},
    "ne": {"red": 0.20, "nir": 0.2444, "nir08": 0.30, "swir22": 0.30},
    "sw": {"red": 0.04, "nir": 0.02154, "nir08": 0.01, "swir22": 0.01},
    "se": {"red": 0.05, "nir": 0.10, "nir08": 0.10, "swir22": 0.20},
}
#: Each band's file name and pixel size in metres, as in Earth Search's sentinel-2-c1-l2a items.
BANDS = {"red": ("B04", 10), "nir": ("B08", 10), "nir08": ("B8A", 20), "swir22": ("B12", 20)}
SCALE, OFFSET = 0.0001, -0.1
#: The fire in the end-to-end tests. After it, a 4 km square of the vegetated north-west quadrant has burned (metres
#: west, east, south and north of the centre); the picture before it is the clear scene, on the same tile.
BURN_BOX_M = (-8_000, -4_000, 2_000, 6_000)
#: A fresh burn scar: dark in near-infrared, bright in shortwave infrared, charcoal brown to the eye.
BURNT = {"red": 0.08, "nir": 0.12, "nir08": 0.10, "swir22": 0.30}
BURNT_RGB = (62, 44, 36)
#: The bands the scene after the fire has: what true colour, infrared and burn severity read.
AFTER_BANDS = ("red", "nir08", "swir22")


#: Two tiles of one pass meeting at a seam, as T33TTG and T32TQM meet near ESRIN: the primary in zone 33 has pixels
#: from 3 km west of the centre eastward, its neighbour in zone 32 up to 1 km east of it, so they overlap by 4 km and
#: the primary decides the overlap. Each is one colour, to tell them apart on the globe.
SEAM_EPSG = {"east": 32633, "west": 32632}
SEAM_RGB = {"east": (235, 110, 40), "west": (40, 150, 235)}
SEAM_EDGE_M = {"east": -3_000, "west": 1_000}


def _overviews(full: np.ndarray, count: int) -> list[np.ndarray]:
    return [full[:: 2**k, :: 2**k].copy() for k in range(count + 1)]


def scene_grid(epsg: int = SCENE_EPSG) -> dict[str, float | int]:
    """The fixture's UTM grid: a 40.96 km square centred on Rome, on the 20 m lattice Sentinel-2 tiles use."""
    e, n = Transformer.from_crs(4326, epsg, always_xy=True).transform(SCENE_CENTRE[1], SCENE_CENTRE[0])
    x0 = round((e - SCENE_HALF_M) / 20) * 20
    y0 = round((n + SCENE_HALF_M) / 20) * 20
    return {"epsg": epsg, "x0": x0, "y0": y0, "centre_e": e, "centre_n": n}


def _side_of_meridian(g: dict[str, float | int], res: int, edge_lon: float, keep_east: bool) -> np.ndarray:
    """Pixels on one side of a meridian, on a grid of ``res`` metres: the meridian's easting found row by row, since
    a meridian is not a grid column away from the zone's centre."""
    side = 2 * SCENE_HALF_M // res
    north = g["y0"] - (np.arange(side) + 0.5) * res
    to_geo = Transformer.from_crs(g["epsg"], 4326, always_xy=True)
    to_utm = Transformer.from_crs(4326, g["epsg"], always_xy=True)
    _, lat = to_geo.transform(np.full(side, g["centre_e"]), north)
    edge_e, _ = to_utm.transform(np.full(side, edge_lon), lat)
    east = g["x0"] + (np.arange(side) + 0.5) * res
    return east[None, :] >= edge_e[:, None] if keep_east else east[None, :] <= edge_e[:, None]


def seam_arrays() -> dict[str, dict[str, np.ndarray]]:
    """The two tiles of the seam: true colour at 10 m and a mask at 20 m, each with no data past its own edge."""
    lat, lon = SCENE_CENTRE
    out = {}
    for name, epsg in SEAM_EPSG.items():
        g = scene_grid(epsg)
        edge_lon = lon + SEAM_EDGE_M[name] / (111_320 * np.cos(np.radians(lat)))
        keep_east = name == "east"
        tci = np.zeros((2 * SCENE_HALF_M // 10, 2 * SCENE_HALF_M // 10, 3), dtype=np.uint8)
        tci[_side_of_meridian(g, 10, edge_lon, keep_east)] = SEAM_RGB[name]
        scl = np.where(_side_of_meridian(g, 20, edge_lon, keep_east), GROUND, 0).astype(np.uint8)[:, :, None]
        out[name] = {"TCI": tci, "SCL": scl, "grid": g}
    return out


def scene_arrays() -> dict[str, np.ndarray]:
    """Full-resolution planted rasters: true colour at 10 m and two scene-class masks at 20 m."""
    g = scene_grid()
    side10 = 2 * SCENE_HALF_M // 10
    east = g["x0"] + (np.arange(side10) + 0.5) * 10
    north = g["y0"] - (np.arange(side10) + 0.5) * 10
    is_east = (east >= g["centre_e"])[None, :]
    is_north = (north >= g["centre_n"])[:, None]
    tci = np.empty((side10, side10, 3), dtype=np.uint8)
    for key, rgb in QUADRANTS.items():
        mask = (is_north if key[0] == "n" else ~is_north) & (is_east if key[1] == "e" else ~is_east)
        tci[mask] = rgb
    side20 = side10 // 2
    e20 = g["x0"] + (np.arange(side20) + 0.5) * 20 - g["centre_e"]
    n20 = g["y0"] - (np.arange(side20) + 0.5) * 20 - g["centre_n"]
    w, east_m, s, north_m = CLOUD_BOX_M
    cloud = ((n20 >= s) & (n20 <= north_m))[:, None] & ((e20 >= w) & (e20 <= east_m))[None, :]
    clear = np.where(cloud, CLOUD, GROUND).astype(np.uint8)[:, :, None]
    cloudy = np.full((side20, side20, 1), CLOUD, dtype=np.uint8)
    return {"TCI": tci, "SCL_clear": clear, "SCL_cloudy": cloudy, **_band_arrays(g)}


def _band_arrays(g: dict[str, float | int]) -> dict[str, np.ndarray]:
    """The four reflectance bands, each on its own pixel grid, planted quadrant by quadrant."""
    out = {}
    for role, (_, res) in BANDS.items():
        side = 2 * SCENE_HALF_M // res
        east = g["x0"] + (np.arange(side) + 0.5) * res
        north = g["y0"] - (np.arange(side) + 0.5) * res
        is_east = (east >= g["centre_e"])[None, :]
        is_north = (north >= g["centre_n"])[:, None]
        band = np.empty((side, side, 1), dtype=np.uint16)
        for key, refl in REFLECTANCE.items():
            mask = (is_north if key[0] == "n" else ~is_north) & (is_east if key[1] == "e" else ~is_east)
            band[mask] = round((refl[role] - OFFSET) / SCALE)
        out[role] = band
    return out


def _burn_mask(g: dict[str, float | int], res: int) -> np.ndarray:
    side = 2 * SCENE_HALF_M // res
    east = g["x0"] + (np.arange(side) + 0.5) * res - g["centre_e"]
    north = g["y0"] - (np.arange(side) + 0.5) * res - g["centre_n"]
    w, e, s, n = BURN_BOX_M
    return ((north >= s) & (north <= n))[:, None] & ((east >= w) & (east <= e))[None, :]


def fire_arrays() -> dict[str, np.ndarray]:
    """The scene after the fire: the clear scene's quadrants with the burned square, under a mask with no cloud."""
    g = scene_grid()
    base = scene_arrays()
    tci = base["TCI"].copy()
    tci[_burn_mask(g, 10)] = BURNT_RGB
    out = {"TCI": tci, "SCL": np.full_like(base["SCL_clear"], GROUND)}
    for role in AFTER_BANDS:
        band = base[role].copy()
        band[_burn_mask(g, BANDS[role][1])] = round((BURNT[role] - OFFSET) / SCALE)
        out[role] = band
    return out


def _band_tiles(res: int) -> list[int]:
    return [1024, 512, 512, 512, 512] if res == 10 else [512, 256, 256, 256, 256]


def write_e2e_scene(out_dir: Path) -> dict[str, object]:
    """Three COGs and a description the end-to-end tests build their catalogue answer from."""
    out_dir.mkdir(parents=True, exist_ok=True)
    arrays = scene_arrays()
    files = {
        "clear/TCI.tif": write_cog(_overviews(arrays["TCI"], 4), tiles=[1024, 512, 512, 512, 512]),
        "clear/SCL.tif": write_cog(_overviews(arrays["SCL_clear"], 4), tiles=[512, 256, 256, 256, 256]),
        "cloudy/SCL.tif": write_cog(_overviews(arrays["SCL_cloudy"], 4), tiles=[512, 256, 256, 256, 256]),
    }
    for role, (name, res) in BANDS.items():
        files[f"clear/{name}.tif"] = write_cog(_overviews(arrays[role], 4), tiles=_band_tiles(res))
    fire = fire_arrays()
    files["after/TCI.tif"] = write_cog(_overviews(fire["TCI"], 4), tiles=_band_tiles(10))
    files["after/SCL.tif"] = write_cog(_overviews(fire["SCL"], 4), tiles=_band_tiles(20))
    for role in AFTER_BANDS:
        name, res = BANDS[role]
        files[f"after/{name}.tif"] = write_cog(_overviews(fire[role], 4), tiles=_band_tiles(res))
    seam = seam_arrays()
    for side, arr in seam.items():
        files[f"seam-{side}/TCI.tif"] = write_cog(_overviews(arr["TCI"], 4), tiles=_band_tiles(10))
        files[f"seam-{side}/SCL.tif"] = write_cog(_overviews(arr["SCL"], 4), tiles=_band_tiles(20))
    for name, data in files.items():
        (out_dir / name).parent.mkdir(parents=True, exist_ok=True)
        (out_dir / name).write_bytes(data)
    g = scene_grid()
    described = {
        "source": f"eoatlas-s2fixtures cogs (numpy {np.__version__}, pyproj {version('pyproj')})",
        "centre": {"lat": SCENE_CENTRE[0], "lon": SCENE_CENTRE[1]},
        "epsg": g["epsg"], "x0": g["x0"], "y0": g["y0"],
        "visual": {"res": 10, "width": arrays["TCI"].shape[1], "size": len(files["clear/TCI.tif"])},
        "scl": {"res": 20, "width": arrays["SCL_clear"].shape[1],
                "size": {"clear": len(files["clear/SCL.tif"]), "cloudy": len(files["cloudy/SCL.tif"])}},
        "quadrants": QUADRANTS,
        "bands": {role: {"file": name, "res": res, "width": arrays[role].shape[1], "size": len(files[f"clear/{name}.tif"])}
                  for role, (name, res) in BANDS.items()},
        "reflectance": REFLECTANCE,
        "scale": SCALE,
        "offset": OFFSET,
        "after": {
            "visual": len(files["after/TCI.tif"]),
            "scl": len(files["after/SCL.tif"]),
            "bands": {role: len(files[f"after/{BANDS[role][0]}.tif"]) for role in AFTER_BANDS},
            "burn_box_m": list(BURN_BOX_M),
            "burnt": BURNT,
            "burnt_rgb": BURNT_RGB,
        },
        "seam": {
            side: {"epsg": arr["grid"]["epsg"], "x0": arr["grid"]["x0"], "y0": arr["grid"]["y0"], "rgb": SEAM_RGB[side],
                   "edge_m": SEAM_EDGE_M[side], "visual": len(files[f"seam-{side}/TCI.tif"]), "scl": len(files[f"seam-{side}/SCL.tif"])}
            for side, arr in seam.items()
        },
    }
    write_json_atomic(out_dir / "scene.json", described)
    log.info("wrote the end-to-end scene to %s (%d bytes of COGs)", out_dir, sum(map(len, files.values())))
    return described


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("what", choices=["utm", "cogs", "oracle"])
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    if args.what == "utm":
        write_utm_vectors(UNIT_DIR / "utm.json")
    elif args.what == "cogs":
        write_e2e_scene(E2E_DIR)
    else:
        write_oracle(UNIT_DIR / "real")


if __name__ == "__main__":
    main()
