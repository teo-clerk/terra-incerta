"""The air scan (fusion phase 7, stage 3): eighteen circles of 250 nautical miles over Europe and its hot areas, asked
of adsb.lol once an hour within its keyless allowance, stopping on a refusal; the interference map's file built from
one scan, each aircraft counted once."""

import json
import math
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import pytest

from eoatlas.feeds import adsblol as air
from eoatlas.feeds.envelope import validate

NOW = datetime(2026, 11, 23, 9, tzinfo=UTC)
NIGHT = datetime(2026, 11, 23, 1, 15, tzinfo=UTC)
"""Just after the Baltic sample was asked (01:13:49 UTC)."""
NOW_MS = int(NOW.timestamp() * 1000)
BALTIC = Path("tests/fixtures/adsblol/baltic-2026-11-23T0113Z.json")
EARTH_KM = 6371.0088


def distance_km(a: tuple[float, float], b: tuple[float, float]) -> float:
    p1, l1, p2, l2 = map(math.radians, (*a, *b))
    h = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin((l2 - l1) / 2) ** 2
    return 2 * EARTH_KM * math.asin(math.sqrt(h))


def plane(hex_: str, lat: float, lon: float, **over) -> dict:
    return {"hex": hex_, "type": "adsb_icao", "version": 2, "alt_baro": 36000, "lat": lat, "lon": lon, "nic": 8, "nac_p": 10,
            "seen_pos": 0.5, **over}


class TestThePlan:
    def test_a_day_of_scans_leaves_room_in_the_keyless_allowance(self):
        assert len(air.CIRCLES) * air.SCANS_PER_DAY <= air.DAILY_ALLOWANCE - air.SPARE_REQUESTS
        assert air.SPARE_REQUESTS >= 50

    def test_the_hot_areas_are_inside_a_circle(self):
        for name, place in air.HOT_AREAS.items():
            assert min(distance_km(place, c) for c in air.CIRCLES) <= air.RADIUS_KM, name

    def test_the_area_covered_is_said_from_the_circles_themselves(self):
        km2 = air.covered_km2()
        assert 8e6 < km2 < 11.5e6
        # Overlap counted once: less than the circles' sum.
        assert km2 < len(air.CIRCLES) * math.pi * air.RADIUS_KM**2

    def test_a_circles_request_names_its_centre_and_reach(self):
        assert air.circle_url((59.5, 26.0)) == "https://api.adsb.lol/v2/lat/59.5/lon/26.0/dist/250"


def answers(handler):
    return httpx.Client(transport=httpx.MockTransport(handler), headers={"User-Agent": air.USER_AGENT})


class TestTheScan:
    def test_asks_every_circle_in_turn_with_a_generic_name(self):
        asked: list[str] = []

        def handler(request: httpx.Request) -> httpx.Response:
            asked.append(str(request.url))
            assert request.headers["User-Agent"] == air.USER_AGENT
            return httpx.Response(200, json={"ac": [], "now": NOW_MS, "total": 0})

        with answers(handler) as client:
            scan = air.scan(client, pause_s=0)
        assert len(asked) == len(air.CIRCLES)
        assert len(scan.answered) == len(air.CIRCLES)
        assert scan.refused is None
        assert "eoatlas" not in air.USER_AGENT.lower() and "incerta" not in air.USER_AGENT.lower()

    def test_stops_at_a_refusal_it_cannot_wait_out_and_keeps_what_came_before(self):
        asked: list[str] = []

        def handler(request: httpx.Request) -> httpx.Response:
            asked.append(str(request.url))
            if len(asked) == 3:
                return httpx.Response(429, headers={"Retry-After": "600"})
            return httpx.Response(200, json={"ac": [], "now": NOW_MS})

        with answers(handler) as client:
            scan = air.scan(client, pause_s=0, sleep=lambda s: None)
        assert len(asked) == 3
        assert len(scan.answered) == 2
        assert scan.refused == "HTTP 429"

    def test_a_short_wait_is_waited_out_once_then_the_scan_goes_on(self):
        asked: list[str] = []
        waited: list[float] = []

        def handler(request: httpx.Request) -> httpx.Response:
            asked.append(str(request.url))
            if len(asked) == 3:
                return httpx.Response(429, headers={"Retry-After": "37"})
            return httpx.Response(200, json={"ac": [], "now": NOW_MS})

        with answers(handler) as client:
            scan = air.scan(client, pause_s=8, sleep=waited.append)
        assert scan.refused is None
        assert len(scan.answered) == len(air.CIRCLES)
        assert 37.0 in waited
        assert asked[2] == asked[3]

    def test_a_second_refusal_of_the_same_circle_ends_the_scan(self):
        def handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(429, headers={"Retry-After": "30"})

        with answers(handler) as client:
            scan = air.scan(client, pause_s=0, sleep=lambda s: None)
        assert scan.answered == []
        assert scan.refused == "HTTP 429"

    def test_requests_are_spaced_to_stay_under_the_burst_limit(self):
        assert air.PAUSE_S >= 6


class TestTheFile:
    def scan_of(self, *payloads: dict) -> "air.Scan":
        return air.Scan(answered=[(air.CIRCLES[i], json.dumps(p).encode()) for i, p in enumerate(payloads)], refused=None)

    def test_one_scan_makes_one_file_each_aircraft_once(self):
        bad = plane("a00001", 59.5, 26.0, nic=5)
        first = {"now": NOW_MS, "ac": [bad, *[plane(f"b0000{i}", 59.5, 26.0) for i in range(9)]]}
        second = {"now": NOW_MS + 4000, "ac": [bad]}
        # Nine of the eighteen circles answered: half, so the file is written, marked partial.
        empty = {"now": NOW_MS + 8000, "ac": []}
        out = air.build_gnss(self.scan_of(first, second, *[empty] * 7), now=NOW)
        validate(out, "gnss")
        records = out["records"]
        assert records["scan"]["aircraft"] == 10
        assert records["scan"]["circles_asked"] == len(air.CIRCLES)
        assert records["scan"]["circles"] == [[c[0], c[1], air.RADIUS_KM] for c in air.CIRCLES[:9]]
        assert records["scan"]["seconds"] == 8
        assert [(c["aircraft"], c["degraded"], c["level"]) for c in records["cells"]] == [(10, 1, "low")]
        assert out["true_at"] == "2026-11-23T09:00:00Z"
        assert "ODbL" in out["licence"]
        assert "adsb.lol" in out["attribution"]
        assert out["partial"] == ["circles not scanned: 9"]

    def test_a_scan_refused_before_half_its_circles_is_not_written(self):
        with pytest.raises(ValueError, match="half"):
            air.build_gnss(air.Scan(answered=[(air.CIRCLES[0], b'{"ac": [], "now": 1}')], refused="HTTP 429"), now=NOW)

    def test_an_answer_that_is_not_json_is_an_error(self):
        with pytest.raises(ValueError):
            air.build_gnss(air.Scan(answered=[(c, b"<html>busy</html>") for c in air.CIRCLES], refused=None), now=NOW)

    def test_the_night_sample_has_one_aircraft_in_the_air(self):
        out = air.build_gnss(air.Scan(answered=[(c, BALTIC.read_bytes()) for c in air.CIRCLES], refused=None), now=NIGHT)
        assert out["records"]["scan"]["aircraft"] == 1
        assert out["true_at"] == "2026-11-23T01:13:49Z"


def test_the_command_reads_saved_answers(tmp_path):
    from eoatlas.feeds import cli
    for c in air.CIRCLES:
        (tmp_path / air.saved_name(c)).write_bytes(BALTIC.read_bytes())
    out = tmp_path / "out"
    assert cli.main(["air", "--saved", str(tmp_path), "--at", "2026-11-23T01:15:00+00:00", "--out", str(out)]) == 0
    written = json.loads((out / "gnss.json").read_text())
    validate(written, "gnss")
    assert written["records"]["scan"]["aircraft"] == 1


def test_the_committed_sample_is_one_scan_the_page_can_read():
    sample = json.loads(Path("web/public/data/feeds/gnss.json").read_text())
    validate(sample, "gnss")
    scan, cells = sample["records"]["scan"], sample["records"]["cells"]
    assert len({c["id"] for c in cells}) == len(cells)
    assert sum(c["aircraft"] for c in cells) == scan["aircraft"]
    assert all(c["level"] in ("low", "medium", "high") and len(c["ring"]) == 6 for c in cells)
    assert scan["edge_km"] == air.EDGE_KM, "the sample is binned at the size the job ships with"
    assert all(c["id"].startswith(f"e{int(air.EDGE_KM)}:") for c in cells)
    assert any(c["level"] == "high" for c in cells), "the daytime sample has cells above low (the Baltic's among them)"



class TestWhatTheFileRefuses:
    def scan_at(self, ms: int, ac: list | None = None, circles: int = 18) -> "air.Scan":
        body = json.dumps({"now": ms, "ac": ac or []}).encode()
        return air.Scan(answered=[(c, body) for c in air.CIRCLES[:circles]], refused=None if circles == 18 else "HTTP 429")

    def test_answers_older_than_a_quarter_hour_or_from_the_future_are_refused(self):
        with pytest.raises(ValueError, match="old"):
            air.build_gnss(self.scan_at(NOW_MS - 16 * 60_000), now=NOW)
        with pytest.raises(ValueError, match="future"):
            air.build_gnss(self.scan_at(NOW_MS + 6 * 60_000), now=NOW)
        assert air.build_gnss(self.scan_at(NOW_MS - 14 * 60_000), now=NOW)["records"]["scan"]["aircraft"] == 0

    def test_a_scan_spread_over_too_long_is_refused(self):
        early = json.dumps({"now": NOW_MS - 12 * 60_000, "ac": []}).encode()
        late = json.dumps({"now": NOW_MS, "ac": []}).encode()
        answered = [(c, early if i == 0 else late) for i, c in enumerate(air.CIRCLES)]
        with pytest.raises(ValueError, match="spread"):
            air.build_gnss(air.Scan(answered=answered, refused=None), now=NOW)

    def test_a_time_without_a_zone_is_refused_plainly(self):
        with pytest.raises(ValueError, match="zone"):
            air.build_gnss(self.scan_at(NOW_MS), now=datetime(2026, 11, 23, 9))

    def test_a_place_far_from_every_circle_is_not_evidence(self):
        """A GPS-loss flag moves the evidence to the last good position, which could be anywhere: kept only near the scan."""
        far = plane("a00001", 59.5, 26.0, gpsOkBefore=1795424000, gpsOkLat=-33.9, gpsOkLon=151.2)
        near = plane("a00002", 59.5, 26.0)
        out = air.build_gnss(self.scan_at(NOW_MS, [far, near]), now=NOW)
        assert out["records"]["scan"]["aircraft"] == 1
        assert all(c["lat"] > 30 for c in out["records"]["cells"])

    def test_a_shorter_scan_does_not_replace_a_fuller_recent_one(self):
        """Recent means a rerun by hand: the scheduled job runs every three hours, and the page keeps a scan for six, so
        the last scheduled file must never hold a fresh one back (the map would go blank before the next run)."""
        previous = air.build_gnss(self.scan_at(NOW_MS - 3_600_000 + 10_000), now=NOW - timedelta(hours=1))
        with pytest.raises(ValueError, match="fewer circles"):
            air.build_gnss(self.scan_at(NOW_MS, circles=12), now=NOW, previous=previous)
        # A full scan, or a fuller one, always replaces it; and the last scheduled file does not hold a short scan back.
        assert air.build_gnss(self.scan_at(NOW_MS), now=NOW, previous=previous)["records"]["scan"]["circles_asked"] == 18
        scheduled = air.build_gnss(self.scan_at(NOW_MS - 3 * 3_600_000), now=NOW - timedelta(hours=3))
        assert len(air.build_gnss(self.scan_at(NOW_MS, circles=12), now=NOW, previous=scheduled)["records"]["scan"]["circles"]) == 12
        assert timedelta(hours=3) > air.KEEP_FULLER_FOR

    def test_the_hot_areas_are_asked_first(self):
        """A scan cut short by a refusal still has them."""
        first = air.CIRCLES[:6]
        for name, place in air.HOT_AREAS.items():
            assert min(distance_km(place, c) for c in first) <= air.RADIUS_KM, name

    def test_an_odd_retry_after_is_no_wait_not_a_crash(self):
        assert air.retry_seconds("37") == 37.0
        for odd in ("\u00b2", "", "0", "-5", "1e3", "91", "Wed, 21 Oct 2026 07:28:00 GMT"):
            assert air.retry_seconds(odd) is None, odd
