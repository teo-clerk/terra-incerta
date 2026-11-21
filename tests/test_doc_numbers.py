"""Every worked number in docs 00-07, asserted against the code that implements it.

A failure here means the code or the document is wrong. Fix whichever it is, and if it is the document,
record the erratum; never loosen the tolerance to make the two agree.
"""

import math

import pytest

from eoatlas.abstention import abstention_threshold
from eoatlas.embeddings import (
    aggregated_norm,
    expected_null_max,
    int8_cosine_error_sd,
    mixed_cell_cosine,
    null_cosine_sd,
    prototype_mode_cosine,
    smallest_visible_fraction,
)
from eoatlas.evaluation.metrics import auc_max, corrected_precision, same_object_neighbours
from eoatlas.orbits import geometry as g
from eoatlas.store.grid import mercator_oversampling_ratio
from eoatlas.store.pyramid import pyramid_overhead, storage_bytes
from eoatlas.vram import GB, MB, InferenceLedger, vit_mlp_activation_bytes

pytestmark = pytest.mark.doc

ITALY_KM2 = 3.02e5  # doc 01 §1, doc 05 §2 (to be re-verified against ISTAT in SOURCES.md)


# ------------------------------------------------------------------ doc 00 §6: abstention


@pytest.mark.parametrize(("kappa", "p_star"), [(2, 0.50), (4, 0.75), (5, 0.80), (10, 0.90)])
def test_abstention_threshold_doc00(kappa, p_star):
    """p* = 1 - 1/κ at the cost ratios of doc 00 §6 and doc 10 B8."""
    assert abstention_threshold(kappa) == pytest.approx(p_star)


def test_abstention_rejects_kappa_below_one():
    """κ < 1 would mean a wrong answer is cheaper than a blank one, which the design forbids."""
    with pytest.raises(ValueError):
        abstention_threshold(0.5)


# ------------------------------------------------------------------ doc 01: embeddings


def test_null_sd_at_64_and_768():
    """σ0 = 1/√d: 0.125 at d = 64 (doc 01 §3); 0.036 at d = 768 (doc 10 A1c)."""
    assert null_cosine_sd(64) == pytest.approx(0.125)
    assert null_cosine_sd(768) == pytest.approx(0.0361, abs=1e-4)


def test_expected_null_max_italy():
    """σ0·√(2 ln N) = 0.73 for Italy at 100 m, N = 3.02e7 (doc 01 §4)."""
    n = int(ITALY_KM2 * 1e2)
    assert math.log(n) == pytest.approx(17.22, abs=0.01)
    assert expected_null_max(n, 64) == pytest.approx(0.73, abs=0.005)


def test_expected_null_max_b3():
    """doc 10 B3: 5e6 cells at d = 64 gives 0.125·√(2·15.42) = 0.694."""
    assert expected_null_max(5_000_000, 64) == pytest.approx(0.694, abs=0.001)


def test_homogeneity_two_class_cell():
    """‖m‖ = √(0.01 + 0.99·0.5) = 0.71 for an even orthogonal two-class cell at n = 100 (doc 01 §5)."""
    assert aggregated_norm(100, 0.5) == pytest.approx(0.7106, abs=1e-4)
    assert aggregated_norm(100, 1.0) == pytest.approx(1.0)


@pytest.mark.parametrize(("f", "cos", "sigmas"), [(0.10, 0.110, 0.9), (0.25, 0.316, 2.5), (0.50, 0.707, 5.7)])
def test_mixed_cell_table(f, cos, sigmas):
    """The doc 01 §6 table: a tenth of a cell is below the noise floor of a 100 m search."""
    value = mixed_cell_cosine(f, 0.0)
    assert value == pytest.approx(cos, abs=1e-3)
    assert value / null_cosine_sd(64) == pytest.approx(sigmas, abs=0.05)


def test_smallest_visible_fraction_b4():
    """doc 10 B4 / doc 01 Ex. 4: with c = 0.2 the 3σ0 fraction is 0.164, about 1640 m² of a 100 m cell."""
    f = smallest_visible_fraction(c=0.2, d=64, n_sigma=3.0)
    assert mixed_cell_cosine(f, 0.2) == pytest.approx(3 * 0.125, abs=1e-6)
    assert f == pytest.approx(0.1641, abs=1e-3)
    assert f * 100 * 100 == pytest.approx(1641, abs=10)


def test_int8_error_is_55_times_below_null():
    """Δ/√12 = 0.00226, about 55 times smaller than σ0 (doc 01 §7); both quantised, √2 larger (doc 10 B5)."""
    assert int8_cosine_error_sd() == pytest.approx(0.00226, abs=1e-5)
    assert null_cosine_sd(64) / int8_cosine_error_sd() == pytest.approx(55.2, abs=0.5)
    assert int8_cosine_error_sd(both_quantised=True) == pytest.approx(0.00320, abs=1e-5)


def test_prototype_sits_between_two_orthogonal_modes():
    """√((1 + c)/2) = 0.71 at c = 0: the prototype is equally far from Tuscan and Sicilian vineyards (doc 07 §3)."""
    assert prototype_mode_cosine(0.0) == pytest.approx(0.7071, abs=1e-4)
    assert prototype_mode_cosine(1.0) == pytest.approx(1.0)


# ------------------------------------------------------------------ doc 02 / doc 06: habitat and retrieval


def test_auc_max():
    """AUC_max = 1 - a/2: 0.90 at a = 0.2 (doc 02 §6), 0.825 at a = 0.35 (doc 10 B6)."""
    assert auc_max(0.2) == pytest.approx(0.90)
    assert auc_max(0.35) == pytest.approx(0.825)


def test_corrected_precision():
    """P_corr = 0.60 + 0.40·0.30 = 0.72 (doc 06 §3)."""
    assert corrected_precision(0.60, 0.30) == pytest.approx(0.72)


def test_same_object_neighbours():
    """A 1 km² solar farm at 100 m is the query and 99 neighbours (doc 06 §4)."""
    assert same_object_neighbours(1e6, 100.0) == pytest.approx(99.0)


# ------------------------------------------------------------------ doc 05: store


def test_mercator_oversamples_the_alps_by_41_percent():
    """sec²47° / sec²36° = 2.150 / 1.528 = 1.41 (doc 05 §4)."""
    assert mercator_oversampling_ratio(47.0, 36.0) == pytest.approx(1.41, abs=0.005)


def test_storage_and_pyramid():
    """Italy at 100 m, int8, d = 64: 1.93 GB per year; a full ×100 pyramid costs 1.0101 S (doc 05 §2-3)."""
    cells = int(ITALY_KM2 * 1e2)
    assert storage_bytes(cells, 64, with_homogeneity=False, with_count=False) == pytest.approx(1.93e9, rel=0.005)
    assert pyramid_overhead(levels=12) == pytest.approx(1.0101, abs=1e-4)


# ------------------------------------------------------------------ doc 03: orbits


def test_sentinel2_kepler():
    """T = 100.6 min, 14.32 orbits/day, v = 7.459, v_g = 6.641 km/s, 1926 km²/s, Italy in 157 s (doc 03 §2-3)."""
    h, w = g.SENTINEL_2.altitude_km, g.SENTINEL_2.swath_km
    assert g.period_s(h) / 60 == pytest.approx(100.6, abs=0.05)
    assert g.orbits_per_day(h) == pytest.approx(14.32, abs=0.01)
    assert g.orbital_speed_km_s(h) == pytest.approx(7.459, abs=0.001)
    assert g.ground_speed_km_s(h) == pytest.approx(6.641, abs=0.001)
    assert g.swath_area_rate_km2_s(h, w) == pytest.approx(1926, abs=1)
    assert ITALY_KM2 / g.swath_area_rate_km2_s(h, w) == pytest.approx(157, abs=0.5)


def test_sentinel2_revisit_is_derived_not_quoted():
    """Track spacing 2798 km at the equator, filled by a 290 km swath in ≈ 10 days (doc 03 §3).

    Erratum E1 (docs/ERRATA.md): 2798 / 290 = 9.65, which doc 03 §3 truncates to 9.6.
    """
    h, w = g.SENTINEL_2.altitude_km, g.SENTINEL_2.swath_km
    assert g.equatorial_track_spacing_km(h) == pytest.approx(2798, abs=2)
    assert g.revisit_days(h, w) == pytest.approx(9.65, abs=0.01)


def test_sentinel1_kepler():
    """T = 98.6 min and 14.60 orbits per day (doc 03 §2)."""
    assert g.period_s(g.SENTINEL_1_IW.altitude_km) / 60 == pytest.approx(98.6, abs=0.05)
    assert g.orbits_per_day(g.SENTINEL_1_IW.altitude_km) == pytest.approx(14.60, abs=0.01)


def test_age_limit_and_timing_error():
    """εW = 29 km for Sentinel-2 at ε = 0.1; 25 km along track is a satellite 3.8 s early (doc 03 §4)."""
    assert g.element_age_limit_days(0.0, 1.0, g.SENTINEL_2.swath_km, 0.1) == pytest.approx(29.0)
    assert g.element_age_limit_days(1.0, 2.0, 290.0, 0.1) == pytest.approx(14.0)
    assert g.element_age_limit_days(40.0, 2.0, 290.0, 0.1) == 0.0
    assert g.along_track_timing_error_s(25.0, g.SENTINEL_2.altitude_km) == pytest.approx(3.8, abs=0.05)


def test_one_fringe_and_line_of_sight():
    """λ/2 = 2.78 cm; 18 mm is 0.65 fringe; 10 mm vertical at 39° is 7.8 mm LOS (doc 03 §6)."""
    lam = g.SENTINEL_1_IW.wavelength_m
    assert g.fringe_displacement_m(lam) == pytest.approx(0.02775, abs=1e-5)
    assert g.fringes(0.018, lam) == pytest.approx(0.65, abs=0.005)
    assert g.los_from_vertical(10.0, 39.0) == pytest.approx(7.8, abs=0.05)


def test_b7_vertical_from_los():
    """doc 10 B7: -6 mm/yr LOS at 34° is -7.24 mm/yr vertical, if (and only if) the motion is vertical."""
    assert g.vertical_from_los(-6.0, 34.0) == pytest.approx(-7.24, abs=0.01)


def test_side_looking_swath_flat_earth_overstates():
    """Spherical ground ranges give a narrower IW swath than h·tanθ (doc 03 §4, Exercise 3)."""
    near, far = g.side_looking_swath_km(g.SENTINEL_1_IW)
    h = g.SENTINEL_1_IW.altitude_km
    flat = h * (math.tan(math.radians(46.0)) - math.tan(math.radians(29.1)))
    assert 0 < near < far
    assert far - near < flat
    assert 240 < far - near < 300


# ------------------------------------------------------------------ doc 07: search cost and VRAM


def test_exact_scan_cost():
    """N·d = 1.93e9 multiply-adds per query; 0.19 s at 1e10 per second (doc 07 §2)."""
    macs = ITALY_KM2 * 1e2 * 64
    assert macs == pytest.approx(1.93e9, rel=0.005)
    assert macs / 1e10 == pytest.approx(0.19, abs=0.005)


def test_vit_inference_ledger():
    """ViT-B/16 at 224 px, B = 256: 0.75 + 0.17 + 0.64 = 1.56 GB (doc 07 §8)."""
    assert vit_mlp_activation_bytes(197, 768) / MB == pytest.approx(1.21, abs=0.01)
    ledger = InferenceLedger(context_bytes=0.75 * GB, parameter_count=86_000_000, batch=256,
                             max_activation_bytes_per_sample=2.5 * MB)
    assert ledger.weights_bytes / GB == pytest.approx(0.172, abs=1e-3)
    assert ledger.peak_bytes / GB == pytest.approx(1.56, abs=0.01)
    assert ledger.agrees_with(1.45 * GB)
    assert not ledger.agrees_with(1.0 * GB)
