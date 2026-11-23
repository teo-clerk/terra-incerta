"""The interference map's grid (fusion phase 7, stage 3): hexagons of one size over Europe, drawn in a Lambert azimuthal
equal-area plane centred where the EU's own equal-area grid is (EPSG:3035's 52° N 10° E), so every cell has the same
area on the ground, whatever its latitude."""

import math

import pytest

from eoatlas.feeds import hexgrid as hg

EDGE_KM = 25.0


def test_the_projection_goes_there_and_back():
    for lat, lon in [(52, 10), (35, -10), (70, 40), (60.1, 24.9), (34.5, 35.0)]:
        x, y = hg.forward(lat, lon)
        back = hg.inverse(x, y)
        assert back == pytest.approx((lat, lon), abs=1e-9)


def test_the_centre_is_the_origin_and_north_is_up():
    assert hg.forward(52, 10) == pytest.approx((0.0, 0.0), abs=1e-6)
    x, y = hg.forward(53, 10)
    assert x == pytest.approx(0.0, abs=1e-6) and y > 0


def test_the_projection_keeps_areas():
    """A small square in degrees has the same area on the sphere and in the plane, here and far from the centre."""
    for lat, lon in [(52, 10), (36, -8), (66, 38)]:
        d = 0.01
        corners = [hg.forward(lat, lon), hg.forward(lat, lon + d), hg.forward(lat + d, lon + d), hg.forward(lat + d, lon)]
        plane = 0.5 * abs(sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(corners, corners[1:] + corners[:1], strict=True)))
        sphere = hg.R_M**2 * math.radians(d) * (math.sin(math.radians(lat + d)) - math.sin(math.radians(lat)))
        assert plane == pytest.approx(sphere, rel=1e-4)


def test_a_cell_holds_its_own_centre_and_its_corners_are_an_edge_from_it():
    for lat, lon in [(52, 10), (59.5, 26), (35, 33), (44, 34), (61, -5)]:
        cell = hg.cell_of(lat, lon, EDGE_KM)
        c_lat, c_lon = hg.centre(cell, EDGE_KM)
        assert hg.cell_of(c_lat, c_lon, EDGE_KM) == cell
        cx, cy = hg.forward(c_lat, c_lon)
        ring = hg.ring(cell, EDGE_KM)
        assert len(ring) == 6
        for v_lat, v_lon in ring:
            vx, vy = hg.forward(v_lat, v_lon)
            assert math.hypot(vx - cx, vy - cy) == pytest.approx(EDGE_KM * 1000, rel=1e-9)


def test_a_point_lands_in_the_cell_whose_centre_is_nearest_in_the_plane():
    """Hexagons are the plane's nearest-centre cells: a point on either side of a shared edge goes to its own side."""
    cell = hg.cell_of(52, 10, EDGE_KM)
    cx, cy = hg.forward(*hg.centre(cell, EDGE_KM))
    apothem = EDGE_KM * 1000 * math.sqrt(3) / 2
    inside = hg.cell_of(*hg.inverse(cx + apothem * 0.99, cy), EDGE_KM)
    outside = hg.cell_of(*hg.inverse(cx + apothem * 1.01, cy), EDGE_KM)
    assert inside == cell
    assert outside != cell


def test_every_cell_has_the_same_area():
    assert hg.cell_area_km2(EDGE_KM) == pytest.approx(3 * math.sqrt(3) / 2 * EDGE_KM**2)


def test_a_cell_id_is_a_short_string_that_names_its_size():
    cell = hg.cell_of(59.5, 26, EDGE_KM)
    ident = hg.cell_id(cell, EDGE_KM)
    assert ident.startswith("e25:")
    assert hg.parse_id(ident) == (cell, EDGE_KM)
    assert hg.parse_id("e25:x,1") is None
