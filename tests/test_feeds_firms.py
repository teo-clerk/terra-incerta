"""The fires feed (fusion phase 4, stage 3): NASA FIRMS's keyless 24-hour files (VIIRS on NOAA-20 and NOAA-21, MODIS),
low-confidence detections left out, detections joined into fires where their 0.05° cells touch, a burning area wider
than 30 km split into pieces that say how wide the whole is. The parsing tests follow God's Eye View's
src/data/firmsCsv.test.mjs and firmsAdapt.test.mjs."""

import json
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import pytest

from eoatlas.feeds import firms
from eoatlas.feeds.envelope import validate

NOW = datetime(2026, 11, 22, 12, tzinfo=UTC)
SAMPLE = Path("web/public/data/feeds/fires.json")
VIIRS = "latitude,longitude,bright_ti4,scan,track,acq_date,acq_time,satellite,confidence,version,bright_ti5,frp,daynight"
MODIS = "latitude,longitude,brightness,scan,track,acq_date,acq_time,satellite,confidence,version,bright_t31,frp,daynight"


def viirs(lat, lon, *, frp=5.0, date="2026-11-22", time="0930", sat="N20", conf="nominal", dn="D") -> str:
    return f"{lat},{lon},330.1,0.4,0.4,{date},{time},{sat},{conf},2.0NRT,290.2,{frp},{dn}"


def modis(lat, lon, *, frp=20.0, date="2026-11-22", time="1015", sat="T", conf="80", dn="D") -> str:
    return f"{lat},{lon},340.2,1.2,1.1,{date},{time},{sat},{conf},6.1NRT,300.3,{frp},{dn}"


def csv(header: str, *rows: str) -> str:
    return "\n".join([header, *rows]) + "\n"


class TestParse:
    def test_reads_viirs_and_modis_columns(self):
        [v] = firms.parse(csv(VIIRS, viirs(-19.0, 122.3, frp=56.3, sat="N21", dn="N")), now=NOW)
        assert (v.lat, v.lon, v.frp, v.satellite, v.night) == (-19.0, 122.3, 56.3, firms.NOAA_21, True)
        assert v.at == datetime(2026, 11, 22, 9, 30, tzinfo=UTC)
        [m] = firms.parse(csv(MODIS, modis(10.0, 20.0, sat="A")), now=NOW)
        assert (m.frp, m.satellite, m.night) == (20.0, firms.AQUA, False)

    def test_an_unpadded_time_is_read_as_hours_and_minutes(self):
        [a, b] = firms.parse(csv(VIIRS, viirs(1, 1, time="45"), viirs(1, 1, time="0")), now=NOW)
        assert (a.at.hour, a.at.minute, b.at.hour, b.at.minute) == (0, 45, 0, 0)

    def test_an_impossible_date_or_time_is_left_out(self):
        rows = [viirs(1, 1, date="2026-02-30"), viirs(1, 1, time="2460"), viirs(1, 1, time="12a"), viirs(1, 1, date="22/11/2026")]
        assert firms.parse(csv(VIIRS, *rows), now=datetime(2026, 3, 1, tzinfo=UTC)) == []

    def test_low_confidence_is_left_out(self):
        rows = [viirs(1, 1, conf="low"), viirs(2, 2, conf="l"), viirs(3, 3, conf="high"), viirs(4, 4, conf="n")]
        assert [d.lat for d in firms.parse(csv(VIIRS, *rows), now=NOW)] == [3.0, 4.0]
        rows = [modis(1, 1, conf="29"), modis(2, 2, conf="30"), modis(3, 3, conf="x")]
        assert [d.lat for d in firms.parse(csv(MODIS, *rows), now=NOW)] == [2.0]

    def test_only_the_24_hours_to_the_run_and_two_hours_of_clock_skew(self):
        rows = [viirs(1, 1, date="2026-11-21", time="1159"), viirs(2, 2, date="2026-11-21", time="1200"),
                viirs(3, 3, time="1400"), viirs(4, 4, time="1401")]
        assert [d.lat for d in firms.parse(csv(VIIRS, *rows), now=NOW)] == [2.0, 3.0]

    def test_blank_or_impossible_places_and_short_rows_are_left_out(self):
        rows = [viirs("", 1), viirs(1, ""), viirs(95, 1), viirs(1, 200), viirs("nan", 1), "1,2,3", "", viirs(5, 5)]
        assert [d.lat for d in firms.parse(csv(VIIRS, *rows).replace("\n", "\r\n"), now=NOW)] == [5.0]

    def test_a_missing_strength_counts_as_none(self):
        [d] = firms.parse(csv(VIIRS, viirs(1, 1, frp="")), now=NOW)
        assert d.frp == 0.0

    def test_a_header_only_file_is_no_fire(self):
        assert firms.parse(VIIRS + "\n", now=NOW) == []

    @pytest.mark.parametrize("body", ["<html>Service unavailable</html>", "Invalid MAP_KEY", "", "a,b,c\n1,2,3"])
    def test_an_answer_that_is_not_firms_csv_is_refused(self, body):
        with pytest.raises(ValueError):
            firms.parse(body, now=NOW)


def detection(lat, lon, *, frp=5.0, minute=0, satellite=firms.NOAA_20, night=False):
    return firms.Detection(lat, lon, frp, datetime(2026, 11, 22, 6, tzinfo=UTC) + timedelta(minutes=minute), satellite, night)


class TestJoin:
    def test_detections_in_touching_cells_are_one_fire(self):
        dets = [detection(38.01, -120.01, frp=10, minute=0), detection(38.06, -119.97, frp=30, minute=90, satellite=firms.TERRA, night=True),
                detection(40.0, -110.0)]
        fires = firms.join(dets)
        assert len(fires) == 2
        big = max(fires, key=lambda f: f.detections)
        assert (big.detections, big.frp_max, big.frp_sum, big.night) == (2, 30.0, 40.0, 1)
        assert big.satellites == firms.NOAA_20 | firms.TERRA
        assert big.first == datetime(2026, 11, 22, 6, tzinfo=UTC) and big.last == datetime(2026, 11, 22, 7, 30, tzinfo=UTC)
        assert big.lat == pytest.approx(38.035) and big.lon == pytest.approx(-119.99)
        assert big.area_km == 0

    def test_cells_that_do_not_touch_are_two_fires(self):
        assert len(firms.join([detection(38.01, -120.01), detection(38.16, -120.01)])) == 2

    def test_a_fire_across_the_date_line_is_one_fire(self):
        [fire] = firms.join([detection(10.0, 179.98), detection(10.0, -179.98)])
        assert abs(fire.lon) > 179.9

    def test_a_burning_area_wider_than_30_km_is_split_and_says_how_wide(self):
        chain = [detection(5.0 + 0.04 * i, 20.0) for i in range(25)]  # about 110 km of touching cells
        fires = firms.join(chain)
        assert len(fires) >= 4
        assert all(f.area_km > firms.MAX_FIRE_KM and f.span_km <= firms.MAX_FIRE_KM for f in fires)
        assert sum(f.detections for f in fires) == 25

    def test_each_fire_has_an_id_a_link_can_carry_and_the_same_cell_gives_the_same_id(self):
        a = firms.join([detection(38.01, -120.01), detection(38.06, -119.97)])
        b = firms.join([detection(38.06, -119.97), detection(38.01, -120.01), detection(38.02, -120.0)])
        assert a[0].id == b[0].id and a[0].id.startswith("f")


class TestBuild:
    def test_writes_columns_strongest_first(self):
        answers = {s.name: csv(VIIRS, viirs(1, 1, frp=3, sat=code), viirs(30, 30, frp=90, sat=code)).encode()
                   for s, code in zip(firms.SOURCES[:2], ("N20", "N21"), strict=True)}
        answers[firms.SOURCES[2].name] = csv(MODIS, modis(30.01, 30.01, frp=40)).encode()
        feed = firms.build(answers, now=NOW)
        validate(feed, "fires")
        r = feed["records"]
        assert r["detections"] == 5 and len(r["id"]) == 2
        assert r["frp_sum"][0] == 220.0 and r["n"][0] == 3
        assert all(len(r[k]) == 2 for k in firms.COLUMNS)
        assert r["sats"][0] == firms.NOAA_20 | firms.NOAA_21 | firms.TERRA
        assert feed["attribution"] == "Active fire data: NASA FIRMS (LANCE, ESDIS)"
        assert feed["true_at"] == "2026-11-22T10:15:00Z"
        assert feed["partial"] == []

    def test_times_are_minutes_after_the_base(self):
        r = firms.build({firms.SOURCES[0].name: csv(VIIRS, viirs(1, 1, time="0930"), viirs(1.01, 1.01, time="1000")).encode()}, now=NOW)["records"]
        assert r["base"] == "2026-11-22T09:30:00Z" and (r["first"], r["last"]) == ([0], [30])

    def test_a_missing_or_refused_file_makes_the_feed_partial(self):
        answers = {firms.SOURCES[0].name: csv(VIIRS, viirs(1, 1)).encode(), firms.SOURCES[1].name: None,
                   firms.SOURCES[2].name: b"<html>oops</html>"}
        assert firms.build(answers, now=NOW)["partial"] == [firms.SOURCES[1].name, firms.SOURCES[2].name]

    def test_with_no_file_at_all_nothing_is_published(self):
        with pytest.raises(ValueError):
            firms.build({s.name: None for s in firms.SOURCES}, now=NOW)

    def test_no_fire_anywhere_is_refused_so_the_last_file_is_kept(self):
        # The Earth always has fires burning: files with none in 24 hours are stale, not a quiet planet.
        with pytest.raises(ValueError, match="stale"):
            firms.build({s.name: (VIIRS + "\n").encode() for s in firms.SOURCES}, now=NOW)

    def test_a_malformed_row_or_a_byte_order_mark_costs_that_row_not_the_file(self):
        huge = '"' + "x" * 200_000 + '"'  # longer than the csv module's field limit: csv.Error, not ValueError
        text = "\ufeff" + "\n".join([VIIRS, viirs(10.0, 20.0), "1,2,3", huge, viirs(10.1, 20.1, conf="\u00b2")]) + "\n"
        got = firms.parse(text, now=NOW)
        assert [(d.lat, d.lon) for d in got] == [(10.0, 20.0)]


class TestFetch:
    def test_asks_each_file_once_and_keeps_the_others_when_one_fails(self):
        asked = []

        def answer(request: httpx.Request) -> httpx.Response:
            asked.append(str(request.url))
            return httpx.Response(503) if "noaa-21" in str(request.url) else httpx.Response(200, text=VIIRS + "\n")

        with httpx.Client(transport=httpx.MockTransport(answer)) as client:
            answers = firms.fetch(client)
        assert sorted(asked) == sorted(s.url for s in firms.SOURCES)
        assert answers[firms.SOURCES[1].name] is None and answers[firms.SOURCES[0].name] is not None


def test_the_committed_sample_is_a_fires_feed():
    feed = json.loads(SAMPLE.read_text())
    validate(feed, "fires")
    r = feed["records"]
    assert 1_000 <= len(r["id"]) <= firms.MAX_FIRES
    assert all(len(r[k]) == len(r["id"]) for k in firms.COLUMNS)
