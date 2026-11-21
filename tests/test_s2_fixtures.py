"""The fixtures behind the in-browser Sentinel-2 reader: UTM vectors from pyproj, and COGs in GDAL's layout."""

from __future__ import annotations

import json
import struct

import numpy as np
import pytest
from pyproj import Transformer

from eoatlas import s2fixtures as fx


def test_utm_vectors_come_from_pyproj_and_cover_the_hard_cases():
    vectors = fx.utm_vectors()
    epsgs = {v["epsg"] for v in vectors}
    assert any(e > 32700 for e in epsgs), "the southern hemisphere, with its false northing"
    assert any(abs(v["lon"] - (v["zone_cm"])) > 3.5 for v in vectors), "a point beyond its zone's 3° half-width"
    assert any(v["lat"] > 70 for v in vectors), "the far north"
    for v in vectors:
        back = Transformer.from_crs(v["epsg"], 4326, always_xy=True).transform(v["e"], v["n"])
        assert back[0] == pytest.approx(v["lon"], abs=1e-9)
        assert back[1] == pytest.approx(v["lat"], abs=1e-9)


def test_utm_vectors_are_written_as_json(tmp_path):
    path = tmp_path / "utm.json"
    fx.write_utm_vectors(path)
    data = json.loads(path.read_text())
    assert data["source"].startswith("pyproj")
    assert len(data["points"]) == len(fx.utm_vectors())


def _levels(width: int, height: int, spp: int, dtype: type, seed: int) -> list[np.ndarray]:
    rng = np.random.default_rng(seed)
    full = rng.integers(1, 9000 if dtype is np.uint16 else 250, size=(height, width, spp)).astype(dtype)
    full[:3, :5] = 0  # a nodata corner
    return [full, full[::2, ::2].copy(), full[::4, ::4].copy()]


@pytest.mark.parametrize(("spp", "dtype", "tile"), [(1, np.uint16, 64), (3, np.uint8, 32), (1, np.uint8, 16)])
def test_a_written_cog_reads_back_tile_for_tile(spp, dtype, tile):
    levels = _levels(150, 110, spp, dtype, seed=spp)
    data = fx.write_cog(levels, tiles=[tile, tile // 2, tile // 2], nodata=0)
    cog = fx.read_cog(data)
    assert [lv.width for lv in cog.levels] == [150, 75, 38]
    for level, original in zip(cog.levels, levels, strict=True):
        assert level.samples == spp
        assert level.bits == 8 * np.dtype(dtype).itemsize
        out = fx.read_level(data, level)
        np.testing.assert_array_equal(out, original)


def test_a_written_cog_has_gdal_layout_headers_first_smallest_overview_first():
    levels = _levels(300, 300, 1, np.uint16, seed=7)
    data = fx.write_cog(levels, tiles=[128, 64, 64], nodata=0)
    cog = fx.read_cog(data)
    assert cog.header_end <= 16_384, "every IFD and tile table fits in the first 16 kB"
    firsts = [min(lv.offsets) for lv in cog.levels]
    assert firsts[2] < firsts[1] < firsts[0], "the coarsest overview's tiles come first in the file"
    # GDAL's block leader (the size as uint32) sits just before each tile, and its trailer repeats the last 4 bytes.
    lv = cog.levels[0]
    off, count = lv.offsets[0], lv.counts[0]
    assert struct.unpack("<I", data[off - 4 : off])[0] == count
    assert data[off + count : off + count + 4] == data[off + count - 4 : off + count]


def test_predictor_two_is_undone_per_sample():
    raw = np.array([[10, 20, 30, 1, 1, 1]], dtype=np.uint8)  # two RGB pixels, horizontally differenced
    assert fx.undo_predictor(raw.reshape(1, 2, 3)).tolist() == [[[10, 20, 30], [11, 21, 31]]]
    wrap = np.array([[[65535], [2]]], dtype=np.uint16)
    assert fx.undo_predictor(wrap).tolist() == [[[65535], [1]]]


def test_histograms_summarise_decoded_pixels():
    arr = np.array([[0, 2, 2], [3, 0, 2]], dtype=np.uint8)
    assert fx.histogram(arr) == {"0": 2, "2": 3, "3": 1}


def test_the_end_to_end_scene_has_its_quadrants_its_cloud_and_gdal_headers(tmp_path):
    described = fx.write_e2e_scene(tmp_path)
    tci = fx.read_cog((tmp_path / "clear" / "TCI.tif").read_bytes())
    assert tci.header_end <= fx.HEADER_BYTES
    assert [lv.width for lv in tci.levels] == [4096, 2048, 1024, 512, 256]
    full = fx.read_level((tmp_path / "clear" / "TCI.tif").read_bytes(), tci.levels[0])
    assert tuple(full[0, 0]) == fx.QUADRANTS["nw"]
    assert tuple(full[-1, -1]) == fx.QUADRANTS["se"]
    assert tuple(full[0, -1]) == fx.QUADRANTS["ne"]
    scl = fx.read_level((tmp_path / "clear" / "SCL.tif").read_bytes(), fx.read_cog((tmp_path / "clear" / "SCL.tif").read_bytes()).levels[0])
    share = float((scl == fx.CLOUD).mean())
    assert 0.005 < share < 0.02, "a cloud over a few per cent of the view, a smaller share of the whole file"
    cloudy = fx.read_cog((tmp_path / "cloudy" / "SCL.tif").read_bytes())
    assert described["scl"]["size"]["cloudy"] == (tmp_path / "cloudy" / "SCL.tif").stat().st_size
    assert cloudy.levels[0].width == described["scl"]["width"] == 2048
    assert described["visual"]["size"] == (tmp_path / "clear" / "TCI.tif").stat().st_size


def test_the_e2e_scene_plants_each_band_by_quadrant(tmp_path):
    described = fx.write_e2e_scene(tmp_path)
    for role, (name, res) in fx.BANDS.items():
        data = (tmp_path / "clear" / f"{name}.tif").read_bytes()
        cog = fx.read_cog(data)
        assert cog.levels[0].bits == 16 and cog.levels[0].width == 40_960 // res
        full = fx.read_level(data, cog.levels[0])
        for key, (row, col) in {"nw": (0, 0), "ne": (0, -1), "sw": (-1, 0), "se": (-1, -1)}.items():
            refl = full[row, col, 0] * fx.SCALE + fx.OFFSET
            assert abs(refl - fx.REFLECTANCE[key][role]) < 1e-4, (role, key)
        assert described["bands"][role]["size"] == len(data)
    nw, ne = fx.REFLECTANCE["nw"], fx.REFLECTANCE["ne"]
    assert abs((nw["nir"] - nw["red"]) / (nw["nir"] + nw["red"]) - 0.8) < 1e-3
    assert abs((ne["nir"] - ne["red"]) / (ne["nir"] + ne["red"]) - 0.1) < 1e-3


def test_the_e2e_fire_burns_one_square_of_the_vegetated_quadrant_after_it(tmp_path):
    described = fx.write_e2e_scene(tmp_path)
    g = fx.scene_grid()
    w, e, s, n = fx.BURN_BOX_M

    def pixel(res: int, east_m: float, north_m: float) -> tuple[int, int]:
        return int((g["centre_n"] + north_m - g["y0"]) / -res), int((g["centre_e"] + east_m - g["x0"]) / res)

    inside, outside = ((w + e) / 2, (s + n) / 2), ((w + e) / 2, n + 1_500)
    for role in fx.AFTER_BANDS:
        name, res = fx.BANDS[role]
        data = (tmp_path / "after" / f"{name}.tif").read_bytes()
        full = fx.read_level(data, fx.read_cog(data).levels[0])
        burnt = full[pixel(res, *inside)][0] * fx.SCALE + fx.OFFSET
        kept = full[pixel(res, *outside)][0] * fx.SCALE + fx.OFFSET
        assert abs(burnt - fx.BURNT[role]) < 1e-4, role
        assert abs(kept - fx.REFLECTANCE["nw"][role]) < 1e-4, role
        assert described["after"]["bands"][role] == len(data)
    tci = (tmp_path / "after" / "TCI.tif").read_bytes()
    full = fx.read_level(tci, fx.read_cog(tci).levels[0])
    assert tuple(full[pixel(10, *inside)]) == fx.BURNT_RGB
    scl = (tmp_path / "after" / "SCL.tif").read_bytes()
    assert set(np.unique(fx.read_level(scl, fx.read_cog(scl).levels[0]))) <= {0, fx.GROUND}
    assert described["after"]["burn_box_m"] == list(fx.BURN_BOX_M)
    # A fresh burn on what was leaves: the drop in burn ratio is far into Key and Benson's "high" class.
    before, after = fx.REFLECTANCE["nw"], fx.BURNT
    ratio = lambda r: (r["nir08"] - r["swir22"]) / (r["nir08"] + r["swir22"])  # noqa: E731
    assert ratio(before) - ratio(after) > 0.66


def test_the_e2e_seam_is_two_tiles_of_one_pass_in_two_zones_overlapping_by_four_km(tmp_path):
    described = fx.write_e2e_scene(tmp_path)
    lat, lon = fx.SCENE_CENTRE
    deg_per_m = 1 / (111_320 * np.cos(np.radians(lat)))

    def colour(side: str, east_m: float) -> tuple[int, ...]:
        g = described["seam"][side]
        e, n = Transformer.from_crs(4326, g["epsg"], always_xy=True).transform(lon + east_m * deg_per_m, lat)
        data = (tmp_path / f"seam-{side}" / "TCI.tif").read_bytes()
        full = fx.read_level(data, fx.read_cog(data).levels[0])
        return tuple(full[int((g["y0"] - n) / 10), int((e - g["x0"]) / 10)])

    east, west = fx.SEAM_RGB["east"], fx.SEAM_RGB["west"]
    assert described["seam"]["east"]["epsg"] == 32633 and described["seam"]["west"]["epsg"] == 32632
    assert colour("east", -5_000) == (0, 0, 0) and colour("east", 2_000) == east  # the primary starts 3 km west
    assert colour("west", -5_000) == west and colour("west", 3_000) == (0, 0, 0)  # its neighbour ends 1 km east
    assert colour("east", -1_000) == east and colour("west", -1_000) == west  # both cover the overlap
    for side in ("east", "west"):
        scl = (tmp_path / f"seam-{side}" / "SCL.tif").read_bytes()
        assert set(np.unique(fx.read_level(scl, fx.read_cog(scl).levels[0]))) == {0, fx.GROUND}
        assert described["seam"][side]["visual"] == len((tmp_path / f"seam-{side}" / "TCI.tif").read_bytes())
