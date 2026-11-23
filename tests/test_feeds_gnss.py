"""Low navigation accuracy reported by aircraft (fusion phase 7, stage 3): the per-aircraft classifier and the cell
bands ported from God's Eye View with its tests, and what one scan of overlapping circles needs on top: each aircraft
counted once, however many circles heard it."""

from pathlib import Path

import pytest

from eoatlas.feeds import gnss
from eoatlas.feeds import hexgrid as hg
from eoatlas.feeds.adsblol import EDGE_KM

BALTIC = Path("tests/fixtures/adsblol/baltic-2026-11-23T0113Z.json")
BLACK_SEA = Path("tests/fixtures/adsblol/black-sea-east-2026-11-23T0129Z.json")


def aircraft(**over) -> dict:
    base = {"hex": "4ca7b5", "type": "adsb_icao", "version": 2, "alt_baro": 35000, "lat": 50.1, "lon": 19.9, "nic": 8,
            "nac_p": 10, "seen_pos": 1.2, "mlat": [], "tisb": []}
    base.update(over)
    return {k: v for k, v in base.items() if v is not ...}


def healthy(hex_: str) -> dict:
    return {"hex": hex_, "lat": 50.1, "lon": 19.9, "nic": 8, "nacp": 10, "gps_lost": False, "degraded": False}


def test_keeps_airborne_decoded_adsb_v1_v2_quality_with_current_positions():
    rows = gnss.normalise({"ac": [
        aircraft(),
        aircraft(hex="000001", type="mlat", nic=..., nac_p=...),
        aircraft(hex="000002", type="tisb_icao"),
        aircraft(hex="000003", version=0),
        aircraft(hex="000004", alt_baro="ground"),
        aircraft(hex="000005", seen_pos=120),
        aircraft(hex="000006", nic=..., nac_p=...),
        aircraft(hex="000007", lat=95),
        aircraft(hex="000008", version=...),
        # Only DO-260A/B (versions 1 and 2) define NIC and NACp.
        aircraft(hex="000009", version=3),
        aircraft(hex="00000a", version="2"),
        aircraft(hex="00000b", version=1.5),
        aircraft(hex="00000c", version=True),
        # A position is current only when its age is known, finite and 0..60 s.
        aircraft(hex="00000d", seen_pos=...),
        aircraft(hex="00000e", seen_pos=None),
        aircraft(hex="00000f", seen_pos=-0.5),
        aircraft(hex="000010", seen_pos="1.2"),
        aircraft(hex="000011", seen_pos=float("nan")),
        aircraft(hex="000012", seen_pos=60.1),
        aircraft(hex="not-hex"),
        aircraft(),
        # A non-ICAO ("~") address still reports for itself over 1090ES ADS-B.
        aircraft(hex="~a1b2c3"),
        aircraft(hex="b00001", version=1, seen_pos=0),
        aircraft(hex="b00002", seen_pos=60),
        None,
    ]})
    assert [r.as_dict() for r in rows] == [healthy("4ca7b5"), healthy("~a1b2c3"), healthy("b00001"), healthy("b00002")]
    assert gnss.normalise({}) is None
    assert gnss.normalise(None) is None


def test_low_nic_low_nacp_or_a_gps_loss_flag_each_mark_an_aircraft_degraded():
    rows = gnss.normalise({"ac": [
        aircraft(hex="a00001", nic=6),
        aircraft(hex="a00002", nac_p=7),
        aircraft(hex="a00003", gpsOkBefore=1790690000.1),
        aircraft(hex="a00004", nic=7, nac_p=8),
    ]})
    assert [(r.hex, r.degraded, r.gps_lost) for r in rows] == [
        ("a00001", True, False), ("a00002", True, False), ("a00003", True, True), ("a00004", False, False)]


def test_mlat_gps_loss_uses_the_last_good_gnss_place_and_ignores_mlat_nic():
    [row] = gnss.normalise({"ac": [aircraft(type="mlat", nac_p=0, nic=0, mlat=["lat", "lon", "nic"], gpsOkBefore=1800000000,
                                            gpsOkLat=54.2, gpsOkLon=19.3)]})
    assert (row.lat, row.lon, row.nic, row.degraded) == (54.2, 19.3, None, True)
    [fine] = gnss.normalise({"ac": [aircraft(type="mlat", nic=0, mlat=["nic"])]})
    assert fine.degraded is False


def test_tisb_accuracy_and_unknown_containment_do_not_make_anomalies():
    rows = gnss.normalise({"ac": [
        aircraft(hex="a00001", nac_p=0, tisb=["nac_p"]),
        aircraft(hex="a00002", nic=0, tisb=["nic"]),
        aircraft(hex="a00003", nic=0, nac_p=10),
        aircraft(hex="a00004", nic=0, nac_p=8),
        aircraft(hex="a00005", nic=6, nac_p=10),
    ]})
    assert [r.degraded for r in rows] == [False, False, False, True, True]


def test_the_level_follows_gpsjams_published_formula_and_bands():
    assert gnss.level(10, 0) == (0.0, "low")
    # One degraded aircraft is always discounted.
    assert gnss.level(10, 1) == (0.0, "low")
    assert gnss.level(50, 2)[1] == "medium"
    assert gnss.level(10, 2)[1] == "medium"
    assert gnss.level(10, 3)[1] == "high"
    assert gnss.level(0, 0)[1] == "low"


def test_ground_vehicles_and_towers_are_not_aircraft():
    """The night sample over the eastern Baltic: ten airport vehicles and towers (adsb_icao_nt, on the ground), two
    aircraft on the ground and one in the air; only the one in the air is evidence."""
    rows = gnss.normalise(gnss.read_answer(BALTIC.read_bytes()))
    assert [r.hex for r in rows] == ["4caa57"]


def test_an_aircraft_heard_in_two_circles_is_counted_once_with_its_freshest_report():
    a = aircraft(hex="a00001", nic=6, seen_pos=5.0)
    b = aircraft(hex="a00001", nic=8, seen_pos=1.0)
    rows = gnss.one_per_aircraft([gnss.normalise({"ac": [a]}), gnss.normalise({"ac": [b]})])
    assert len(rows) == 1
    assert rows[0].degraded is False


def test_a_degraded_aircraft_in_an_overlap_cannot_beat_the_one_aircraft_discount():
    """Counted twice it would make a cell of ten 'medium' (bad - 1 = 1 of 10); counted once it stays 'low'."""
    fine = [aircraft(hex=f"b0000{i}") for i in range(9)]
    bad = aircraft(hex="a00001", nic=5)
    scan = [gnss.normalise({"ac": [*fine, bad]}), gnss.normalise({"ac": [bad]})]
    cells = gnss.cells(gnss.one_per_aircraft(scan), edge_km=25)
    assert len(cells) == 1
    assert (cells[0]["aircraft"], cells[0]["degraded"], cells[0]["level"]) == (10, 1, "low")


def test_cells_carry_their_place_corners_counts_and_band():
    rows = gnss.normalise({"ac": [aircraft(hex="a00001", nic=5), aircraft(hex="a00002", nac_p=6), aircraft(hex="a00003"),
                                  aircraft(hex="a00004", lat=59.5, lon=26.0)]})
    cells = gnss.cells(rows, edge_km=25)
    assert [c["aircraft"] for c in cells] == [3, 1] or [c["aircraft"] for c in cells] == [1, 3]
    busy = next(c for c in cells if c["aircraft"] == 3)
    assert busy["degraded"] == 2
    assert busy["percent"] == pytest.approx(33.3)
    assert busy["level"] == "high"
    assert hg.parse_id(busy["id"]) == (hg.cell_of(50.1, 19.9, 25), 25.0)
    assert len(busy["ring"]) == 6
    assert all(isinstance(v, float) for corner in busy["ring"] for v in corner)
    assert len({c["id"] for c in cells}) == len(cells)


def test_a_real_positive_the_eastern_black_sea_at_night():
    """A real answer (adsb.lol, 2026-11-23 01:29 UTC, 250 nm around 43.3° N 37.0° E, ODbL 1.0): eight of the 22
    aircraft heard reported degraded navigation, most of them along the coast of north-eastern Turkey and Georgia,
    where interference has long been reported. Not a synthetic fixture."""
    rows = gnss.normalise(gnss.read_answer(BLACK_SEA.read_bytes()))
    assert len(rows) == 22
    assert sum(r.degraded for r in rows) == 8
    for edge_km in (50.0, EDGE_KM):  # the size it was first checked at, and the size the map ships with
        cells = gnss.cells(rows, edge_km=edge_km)
        assert any(c["level"] == "high" and c["lat"] > 40.5 and c["lon"] > 39.5 for c in cells), edge_km


def test_an_odd_record_is_skipped_not_fatal():
    rows = gnss.normalise({"ac": [aircraft(hex="a00001", version=[1]), aircraft(hex="a00002", type={}),
                                  aircraft(hex="a00003", type=["adsb_icao"]), aircraft(hex="a00004", version="1"), aircraft(hex="a00005")]})
    assert [r.hex for r in rows] == ["a00005"]


def test_the_freshest_report_is_chosen_by_its_time_not_its_age_in_its_own_answer():
    """Circle one is asked at t0 and hears the aircraft 1 s before; circle two, 16 s later, hears it 10 s before its own
    answer: that report (t0 + 6 s) is the newer one."""
    t0 = 1_795_424_400_000
    first = gnss.normalise({"now": t0, "ac": [aircraft(hex="a00001", nic=8, seen_pos=1.0)]})
    second = gnss.normalise({"now": t0 + 16_000, "ac": [aircraft(hex="a00001", nic=5, seen_pos=10.0)]})
    [row] = gnss.one_per_aircraft([first, second])
    assert row.degraded is True
    [row] = gnss.one_per_aircraft([second, first])
    assert row.degraded is True


def test_within_one_answer_the_newer_of_two_reports_is_kept():
    rows = gnss.normalise({"now": 1_000_000, "ac": [aircraft(hex="a00001", nic=8, seen_pos=9.0), aircraft(hex="a00001", nic=5, seen_pos=2.0)]})
    assert [r.degraded for r in rows] == [True]
