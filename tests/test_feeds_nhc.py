"""The NHC cyclones feed (fusion phase 4, stage 5): NOAA's National Hurricane Center storms from CurrentStorms.json, and
their past points, forecast points and cone from the summary map service, joined by storm and advisory. The status
and join tests follow God's Eye View's src/data/cyclonesProxy.test.mjs. NHC had no active storm when this was written
(22 Nov 2026): the storm layers are read as their schemas describe them, not yet seen with a storm in them. The
fixtures follow those schemas' field names and types (layer 10: year, day and dtg numbers, month and hhmm strings)
and NHC's own status examples (millisecond times, advisory numbers with leading zeros, intensity as a string)."""

import json
from datetime import UTC, datetime
from pathlib import Path

import httpx
import pytest

from eoatlas.feeds import nhc
from eoatlas.feeds.envelope import validate

NOW = datetime(2024, 10, 8, 16, 0, tzinfo=UTC)
SAMPLE = Path("web/public/data/feeds/cyclones-nhc.json")


def storm(sid="al142024", name="Milton", adv="012", issued="2024-10-08T15:00:00.000Z", **over) -> dict:
    return {
        "id": sid, "binNumber": "AT4", "name": name, "classification": "HU", "intensity": "145", "pressure": "905",
        "latitudeNumeric": 22.3, "longitudeNumeric": -88.1, "movementDir": 90, "movementSpeed": 10,
        "lastUpdate": issued, "forecastAdvisory": {"advNum": adv, "issuance": issued, "url": "https://www.nhc.noaa.gov/text/MIATCMAT4.shtml"},
        **over,
    }


def status(*storms) -> bytes:
    return json.dumps({"activeStorms": list(storms)}).encode()


def fc(features) -> dict:
    return {"type": "FeatureCollection", "features": features}


def fpoint(tau, validtime, lon, lat, dvlbl="H", sid="al142024", adv="12"):
    return {"type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]},
            "properties": {"idp_source": f"{sid}-{adv}_5day_pts", "advisnum": adv, "tau": tau, "validtime": validtime,
                           "maxwind": 140, "gust": 170, "dvlbl": dvlbl, "stormtype": "HU"}}


def past(lon, lat, day, hhmm, kt, cls, sid="al142024", source=None) -> dict:
    return {"type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]},
            "properties": {"idp_source": source if source is not None else f"{sid}_pts", "basin": sid[:2], "stormnum": float(sid[2:4]),
                           "year": 2024.0, "month": "10", "day": float(day), "hhmm": hhmm, "dtg": float(f"202410{day:02d}{hhmm[:2]}"),
                           "intensity": float(kt), "stormtype": cls, "lat": lat, "lon": lon}}


def layers(sid="al142024", adv="12") -> dict[int, dict]:
    cone = [[-88.1, 22.3], [-84.0, 25.0], [-80.0, 29.5], [-79.0, 27.0], [-86.0, 21.5], [-88.1, 22.3]]
    return {
        5: fc([fpoint(0, "08/1500", -88.1, 22.3, sid=sid, adv=adv), fpoint(12, "09/0000", -86.6, 23.6, sid=sid, adv=adv),
               fpoint(24, "09/1200", -84.6, 25.6, dvlbl="M", sid=sid, adv=adv), fpoint(36, "10/0000", -82.5, 27.6, sid=sid, adv=adv)]),
        6: fc([{"type": "Feature", "geometry": {"type": "LineString", "coordinates": [[-88.1, 22.3], [-82.5, 27.6]]},
                "properties": {"idp_source": f"{sid}-{adv}_5day_lin", "advisnum": adv}}]),
        7: fc([{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [cone]},
                "properties": {"idp_source": f"{sid}-{adv}_5day_pgn", "advisnum": adv}}]),
        10: fc([past(-94.6, 22.1, 7, "0000", 70, "HU", sid), past(-91.8, 21.8, 7, "1200", 150, "HU", sid),
                past(-89.9, 22.0, 8, "0000", 130, "HU", sid)]),
    }


class TestStatus:
    def test_reads_each_active_storm(self):
        [s] = nhc.parse_status(json.loads(status(storm())), now=NOW).storms
        assert (s.id, s.name, s.advisory, s.wind_kt, s.lat, s.lon) == ("al142024", "Milton", "12", 145, 22.3, -88.1)
        assert s.issued == datetime(2024, 10, 8, 15, tzinfo=UTC)
        assert s.report == "https://www.nhc.noaa.gov/text/MIATCMAT4.shtml"

    def test_an_advisory_number_loses_its_leading_zeros_and_keeps_its_letter(self):
        [s] = nhc.parse_status(json.loads(status(storm(adv="012a"))), now=NOW).storms
        assert s.advisory == "12A"

    def test_a_storm_that_is_malformed_stale_or_from_the_future_is_left_out(self):
        bad = [storm(sid="xx142024"), storm(name="<b>"), storm(issued="2024-10-07T15:00:00Z"),
               storm(issued="2024-10-08T18:00:00Z"), storm(forecastAdvisory={"advNum": "x", "issuance": "2024-10-08T15:00:00Z"}),
               storm(name="M" * 41)]
        got = nhc.parse_status(json.loads(status(*bad, storm(sid="ep102024", name="Kirk"))), now=NOW)
        assert [s.name for s in got.storms] == ["Kirk"]
        assert len(got.left_out) == len(bad) and got.left_out[0] == "the storm Milton (its advisory could not be read)"
        assert got.left_out[1] == "a storm (its advisory could not be read)"

    def test_a_wind_the_page_would_refuse_is_not_kept(self):
        [s] = nhc.parse_status(json.loads(status(storm(intensity="300"))), now=NOW).storms
        assert s.wind_kt is None

    def test_a_report_link_must_be_an_nhc_advisory_page(self):
        [s] = nhc.parse_status(json.loads(status(storm(forecastAdvisory={"advNum": "12", "issuance": "2024-10-08T15:00:00Z",
                                                                         "url": "https://evil.example/text/X.shtml"}))), now=NOW).storms
        assert s.report == "https://www.nhc.noaa.gov/gtwo.php?basin=atlc&fdays=7"

    def test_a_report_link_that_is_not_a_link_falls_back_to_the_outlook(self):
        [s] = nhc.parse_status(json.loads(status(storm(forecastAdvisory={"advNum": "12", "issuance": "2024-10-08T15:00:00.000Z",
                                                                         "url": "https://[x"}))), now=NOW).storms
        assert s.report.startswith("https://www.nhc.noaa.gov/gtwo.php")

    def test_an_answer_without_a_storm_list_is_refused(self):
        with pytest.raises(ValueError):
            nhc.parse_status({"storms": []}, now=NOW)


class TestJoin:
    def test_track_forecast_and_cone_of_the_same_advisory(self):
        [s] = nhc.parse_status(json.loads(status(storm())), now=NOW).storms
        rec = nhc.record(s, layers(), now=NOW)
        assert [p["at"] for p in rec["track"]] == ["2024-10-07T00:00:00Z", "2024-10-07T12:00:00Z", "2024-10-08T00:00:00Z", "2024-10-08T15:00:00Z"]
        assert [(p["at"], p["class"]) for p in rec["forecast"]] == [
            ("2024-10-09T00:00:00Z", "HU"), ("2024-10-09T12:00:00Z", "MH"), ("2024-10-10T00:00:00Z", "HU")]
        assert rec["cone"] and rec["issued"] == "2024-10-08T15:00:00Z" and rec["max_wind_kmh"] == 269
        assert rec["agency"] == "NHC" and rec["id"] == "nhc-al142024"

    def test_without_a_valid_time_a_point_is_its_hours_after_the_advisory_s_synoptic_time(self):
        [s] = nhc.parse_status(json.loads(status(storm())), now=NOW).storms
        got = layers()
        for f in got[5]["features"]:
            f["properties"]["validtime"] = None
        assert [p["at"] for p in nhc.record(s, got, now=NOW)["forecast"]] == ["2024-10-09T00:00:00Z", "2024-10-09T12:00:00Z", "2024-10-10T00:00:00Z"]

    def test_past_points_without_the_storm_in_their_source_are_matched_by_basin_number_and_year(self):
        [s] = nhc.parse_status(json.loads(status(storm())), now=NOW).storms
        got = layers()
        got[10] = fc([past(-94.6, 22.1, 7, "0000", 70, "HU", source="best_track_pts"), past(-91.8, 21.8, 7, "1200", 150, "HU", sid="al152024", source="x"),
                      {**past(-89.9, 22.0, 8, "0000", 130, "HU"), "properties": {**past(-89.9, 22.0, 8, "0000", 130, "HU")["properties"], "dtg": None}}])
        assert [p["at"] for p in nhc.record(s, got, now=NOW)["track"]] == ["2024-10-07T00:00:00Z", "2024-10-08T00:00:00Z", "2024-10-08T15:00:00Z"]

    def test_the_lists_keep_to_the_page_s_limits_and_their_times_strictly_increase(self):
        later = storm(lastUpdate="2024-10-09T03:00:00.000Z")
        [s] = nhc.parse_status(json.loads(status(later)), now=datetime(2024, 10, 9, 2, tzinfo=UTC)).storms
        got = layers()
        got[10] = fc([past(-90 + i * 0.01, 20.0, 1 + i // 24, f"{i % 24:02d}00", 50, "TS") for i in range(100)])
        rec = nhc.record(s, got, now=NOW)
        times = [p["at"] for p in [*rec["track"], *rec["forecast"]]]
        assert len(rec["track"]) <= nhc.MAX_POINTS and times == sorted(set(times))
        assert rec["forecast"][0]["at"] == "2024-10-09T12:00:00Z"  # 09/0000 is before the storm's latest position

    def test_geometry_of_another_advisory_is_never_relabelled(self):
        [s] = nhc.parse_status(json.loads(status(storm(adv="13"))), now=NOW).storms
        rec = nhc.record(s, layers(adv="12"), now=NOW)
        assert rec["forecast"] == [] and rec["cone"] is None and rec["track"][-1]["at"] == "2024-10-08T15:00:00Z"

    def test_a_central_pacific_storm_is_the_cphc_s(self):
        [s] = nhc.parse_status(json.loads(status(storm(sid="cp012024", name="Hone"))), now=NOW).storms
        assert nhc.record(s, {}, now=NOW)["agency"] == "CPHC"


class TestFetch:
    def test_with_no_active_storm_only_the_status_is_asked(self):
        asked = []

        def answer(request: httpx.Request) -> httpx.Response:
            asked.append(request.url.path)
            return httpx.Response(200, content=status())

        with httpx.Client(transport=httpx.MockTransport(answer)) as client:
            _, got = nhc.fetch(client, now=NOW)
        assert asked == ["/CurrentStorms.json"] and got == {}

    def test_asks_each_summary_layer_once_when_a_storm_is_active(self):
        asked = []

        def answer(request: httpx.Request) -> httpx.Response:
            asked.append(request.url.path)
            if request.url.path.endswith("CurrentStorms.json"):
                return httpx.Response(200, content=status(storm()))
            layer = int(request.url.path.split("/")[-2])
            return httpx.Response(503) if layer == 10 else httpx.Response(200, json=layers()[layer])

        with httpx.Client(transport=httpx.MockTransport(answer)) as client:
            _, got = nhc.fetch(client, now=NOW)
        assert len(asked) == 5 and sorted(got) == [5, 6, 7, 10] and got[10] is None


class TestBuild:
    def test_writes_an_nhc_cyclones_feed(self):
        feed = nhc.build(status(storm()), {k: json.dumps(v).encode() for k, v in layers().items()}, now=NOW)
        validate(feed, "cyclones-nhc")
        assert feed["records"][0]["name"] == "Milton" and feed["partial"] == []
        assert feed["true_at"] == "2024-10-08T15:00:00Z"

    def test_a_layer_that_failed_makes_the_feed_partial(self):
        answers = {k: json.dumps(v).encode() for k, v in layers().items()} | {10: None}
        assert nhc.build(status(storm()), answers, now=NOW)["partial"] == ["past points"]

    def test_a_listed_storm_that_could_not_be_read_is_named_so_the_page_never_says_the_ocean_is_quiet(self):
        feed = nhc.build(status(storm(issued="2024-10-01T15:00:00.000Z")), {}, now=NOW)
        assert feed["records"] == [] and feed["partial"] == ["the storm Milton (its advisory could not be read)"]

    @pytest.mark.parametrize("answer", [
        {"error": {"code": 400, "message": "Invalid query"}},
        {"type": "FeatureCollection", "features": [], "exceededTransferLimit": True},
        {"type": "FeatureCollection", "features": [], "properties": {"exceededTransferLimit": True}},
    ])
    def test_an_error_or_a_cut_answer_counts_as_no_answer(self, answer):
        answers = {k: json.dumps(v).encode() for k, v in layers().items()} | {7: json.dumps(answer).encode()}
        feed = nhc.build(status(storm()), answers, now=NOW)
        assert feed["partial"] == ["forecast cones"] and feed["records"][0]["cone"] is None

    def test_no_active_storm_is_a_feed_too(self):
        feed = nhc.build(status(), {}, now=NOW)
        assert feed["records"] == [] and feed["true_at"] == "2024-10-08T16:00:00Z"


def test_the_committed_sample_is_an_nhc_cyclones_feed():
    validate(json.loads(SAMPLE.read_text()), "cyclones-nhc")
