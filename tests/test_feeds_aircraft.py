"""The still picture of air traffic (fusion phase 7, stage 3): the aircraft heard in the air scan, each once with its
newest report, airborne only, in columns the page reads; from the same answers as the interference map."""

import json
from datetime import UTC, datetime
from pathlib import Path

import pytest

from eoatlas.feeds import adsblol as air
from eoatlas.feeds import aircraft as ac
from eoatlas.feeds.envelope import validate

NOW = datetime(2026, 11, 23, 9, tzinfo=UTC)
NOW_MS = int(NOW.timestamp() * 1000)
BALTIC = Path("tests/fixtures/adsblol/baltic-2026-11-23T0113Z.json")


def plane(hex_: str = "4ca7b5", **over) -> dict:
    base = {"hex": hex_, "type": "adsb_icao", "flight": "RYR12AB ", "t": "B738", "category": "A3", "alt_baro": 36000,
            "gs": 451.3, "track": 92.6, "lat": 50.123456, "lon": 19.987654, "seen_pos": 1.5, "mlat": [], "tisb": []}
    base.update(over)
    return {k: v for k, v in base.items() if v is not ...}


class TestOneAircraft:
    def test_keeps_what_the_card_says(self):
        [p] = ac.read_planes({"now": NOW_MS, "ac": [plane()]})
        assert p == ac.Plane(id="4ca7b5", callsign="RYR12AB", type="B738", alt_ft=36000, gs_kt=451, track=93,
                             lat=50.123, lon=19.988, at_ms=NOW_MS - 1500, source="adsb")

    def test_only_aircraft_in_the_air_with_a_current_position(self):
        rows = ac.read_planes({"now": NOW_MS, "ac": [
            plane("a00001", alt_baro="ground"),
            plane("a00002", category="C0"), plane("a00003", category="C2"), plane("a00004", category="C3"),
            plane("a00005", alt_baro=...), plane("a00006", alt_baro=True), plane("a00007", alt_baro=float("nan")),
            plane("a00008", lat=...), plane("a00009", lat=91.0), plane("a0000a", lon="19.9"),
            plane("a0000b", seen_pos=61), plane("a0000c", seen_pos=-1), plane("a0000d", seen_pos=...),
            plane("bad-hex"), None, "x",
            plane("b00001"), plane("~b00002", category=...), plane("b00003", category="B6"),
        ]})
        assert [p.id for p in rows] == ["b00001", "~b00002", "b00003"]

    def test_odd_words_are_left_out_not_published(self):
        [p] = ac.read_planes({"now": NOW_MS, "ac": [plane(flight="<script>", t="Boeing 737", gs=-3, track=400)]})
        assert (p.callsign, p.type, p.gs_kt, p.track) == (None, None, None, None)
        [q] = ac.read_planes({"now": NOW_MS, "ac": [plane(flight=["X"], t={}, gs=True, track="90")]})
        assert (q.callsign, q.type, q.gs_kt, q.track) == (None, None, None, None)
        [r] = ac.read_planes({"now": NOW_MS, "ac": [plane(track=359.7)]})
        assert r.track == 0

    def test_says_where_its_position_came_from(self):
        rows = ac.read_planes({"now": NOW_MS, "ac": [
            plane("a00001"), plane("a00002", type="mlat", mlat=["lat", "lon"]), plane("a00003", type="tisb_icao", tisb=["lat", "lon"]),
            plane("a00004", type="adsr_icao"), plane("a00005", type="mode_s")]})
        assert [p.source for p in rows] == ["adsb", "mlat", "tisb", "adsb", "other"]

    def test_the_newest_of_two_reports_is_kept(self):
        rows = ac.one_per_plane([
            ac.read_planes({"now": NOW_MS, "ac": [plane(seen_pos=1.0, alt_baro=35000)]}),
            ac.read_planes({"now": NOW_MS + 16_000, "ac": [plane(seen_pos=10.0, alt_baro=36000)]}),
        ])
        assert [(p.id, p.alt_ft) for p in rows] == [("4ca7b5", 36000)]

    def test_the_night_sample_over_the_baltic(self):
        """Ten airport vehicles and towers and two aircraft on the ground are left out; one aircraft is in the air."""
        rows = ac.read_planes(json.loads(BALTIC.read_text()))
        assert [p.id for p in rows] == ["4caa57"]


class TestTheFile:
    def scan(self, *payloads: dict, circles: int = 18) -> "air.Scan":
        bodies = [json.dumps(p).encode() for p in payloads]
        return air.Scan([(c, bodies[i % len(bodies)]) for i, c in enumerate(air.CIRCLES[:circles])], None if circles == 18 else "HTTP 429")

    def test_columns_one_aircraft_each_sorted_by_address(self):
        out = air.build_aircraft(self.scan({"now": NOW_MS, "ac": [plane("b00002", lat=55.0, lon=24.0), plane("b00001", lat=55.1, lon=24.1)]}), now=NOW)
        validate(out, "aircraft")
        r = out["records"]
        assert r["id"] == ["b00001", "b00002"]
        assert set(r) == {"scan", "id", "callsign", "type", "alt_ft", "gs_kt", "track", "lat", "lon", "t", "source"}
        assert all(len(r[k]) == 2 for k in r if k != "scan")
        # Each report's time, in seconds from the scan's start (the file's true time).
        assert r["t"] == [-2, -2]
        assert r["scan"]["aircraft"] == 2 and r["scan"]["circles_asked"] == 18
        assert out["true_at"] == "2026-11-23T09:00:00Z"
        assert out["licence"].startswith("Open Database License (ODbL) 1.0")
        assert "adsb.lol" in out["attribution"]

    def test_refused_like_the_map_under_half_the_circles_or_out_of_time(self):
        with pytest.raises(ValueError, match="under half"):
            air.build_aircraft(self.scan({"now": NOW_MS, "ac": []}, circles=8), now=NOW)
        with pytest.raises(ValueError, match="old"):
            air.build_aircraft(self.scan({"now": NOW_MS - 20 * 60_000, "ac": []}), now=NOW)
        partial = air.build_aircraft(self.scan({"now": NOW_MS, "ac": []}, circles=12), now=NOW)
        assert partial["partial"] == ["circles not scanned: 6"]

    def test_an_aircraft_far_from_every_circle_is_left_out(self):
        out = air.build_aircraft(self.scan({"now": NOW_MS, "ac": [plane("b00001", lat=-33.9, lon=151.2), plane("b00002", lat=55.0, lon=24.0)]}), now=NOW)
        assert out["records"]["id"] == ["b00002"]


def test_the_command_writes_both_files_from_one_scan(tmp_path):
    from eoatlas.feeds import cli
    for c in air.CIRCLES:
        (tmp_path / air.saved_name(c)).write_bytes(BALTIC.read_bytes())
    out = tmp_path / "out"
    assert cli.main(["air", "--saved", str(tmp_path), "--at", "2026-11-23T01:15:00+00:00", "--out", str(out)]) == 0
    validate(json.loads((out / "gnss.json").read_text()), "gnss")
    planes = json.loads((out / "aircraft.json").read_text())
    validate(planes, "aircraft")
    assert planes["records"]["id"] == ["4caa57"]


def test_the_committed_sample_is_one_scan_the_page_can_read():
    sample = json.loads(Path("web/public/data/feeds/aircraft.json").read_text())
    validate(sample, "aircraft")
    r = sample["records"]
    assert len(set(r["id"])) == len(r["id"]) == r["scan"]["aircraft"] > 100
    assert all(len(r[k]) == len(r["id"]) for k in r if k != "scan")


class TestWhatIsNotPublished:
    def test_aircraft_whose_owners_asked_not_to_be_shown_and_military_ones(self):
        """readsb's database flags: 1 military, 4 a privacy ICAO address (PIA), 8 on the FAA's LADD list."""
        rows = ac.read_planes({"now": NOW_MS, "ac": [
            plane("a00001", dbFlags=1), plane("a00002", dbFlags=4), plane("a00003", dbFlags=8), plane("a00004", dbFlags=9),
            plane("a00005", dbFlags=2), plane("a00006", dbFlags=0), plane("a00007"),
            plane("a00008", dbFlags="1"), plane("a00009", dbFlags=True),
        ]})
        assert [p.id for p in rows] == ["a00005", "a00006", "a00007"]

    def test_positions_to_about_a_hundred_metres(self):
        [p] = ac.read_planes({"now": NOW_MS, "ac": [plane(lat=50.123456, lon=19.987654)]})
        assert (p.lat, p.lon) == (50.123, 19.988)

    def test_no_barometric_altitude_is_not_known_to_be_in_the_air(self):
        assert ac.read_planes({"now": NOW_MS, "ac": [plane(alt_baro=..., alt_geom=36500)]}) == []


class TestBothFilesFromOneScan:
    def scan(self, circles: int) -> "air.Scan":
        body = json.dumps({"now": NOW_MS, "ac": [plane("b00001", lat=55.0, lon=24.0)]}).encode()
        return air.Scan([(c, body) for c in air.CIRCLES[:circles]], None if circles == 18 else "HTTP 429")

    def test_a_shorter_scan_holds_back_both_files_or_neither(self):
        from datetime import timedelta
        earlier = NOW - timedelta(minutes=50)
        full = air.Scan([(c, json.dumps({"now": NOW_MS - 50 * 60_000, "ac": []}).encode()) for c in air.CIRCLES], None)
        previous = air.build_aircraft(full, now=earlier)
        with pytest.raises(ValueError, match="fewer circles"):
            air.build_aircraft(self.scan(12), now=NOW, previous=previous)
        assert air.build_aircraft(self.scan(18), now=NOW, previous=previous)["records"]["id"] == ["b00001"]

    def test_the_command_says_so_when_a_file_is_kept(self, tmp_path):
        from eoatlas.feeds import cli
        for c in air.CIRCLES[:6]:
            (tmp_path / air.saved_name(c)).write_bytes(BALTIC.read_bytes())
        assert cli.main(["air", "--saved", str(tmp_path), "--at", "2026-11-23T01:15:00+00:00", "--out", str(tmp_path / "out")]) == 1
        assert not (tmp_path / "out" / "aircraft.json").exists()
