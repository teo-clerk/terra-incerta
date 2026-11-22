"""The GDACS cyclones feed (fusion phase 4, stage 4): the current tropical cyclones from GDACS's event list, and for
each its track, forecast and uncertainty cone from its geometry, asked politely (GDACS's robots.txt: one request a
minute, between 04:00 and 06:45 UTC). New code: God's Eye View has no GDACS parser."""

import json
from datetime import UTC, datetime
from pathlib import Path

import httpx
import pytest

from eoatlas.feeds import gdacs
from eoatlas.feeds.envelope import validate

NOW = datetime(2026, 11, 22, 5, 0, tzinfo=UTC)
SAMPLE = Path("web/public/data/feeds/cyclones-gdacs.json")


def event(eventid=1001350, episodeid=20, name="XAVIER-26", current="true", lon=-167.6, lat=-11.6, **over) -> dict:
    props = {
        "eventtype": "TC", "eventid": eventid, "episodeid": episodeid, "eventname": name, "name": f"Tropical Cyclone {name}",
        "alertlevel": "Green", "iscurrent": current, "country": "Cook Islands, American Samoa", "source": "JTWC",
        "fromdate": "2026-11-15T06:00:00", "todate": "2026-11-22T06:00:00", "datemodified": "2026-11-22T09:05:03",
        "severitydata": {"severity": 240.7392, "severitytext": "Tropical Storm (maximum wind speed of 241 km/h)", "severityunit": "km/h"},
        **over,
    }
    return {"type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]}, "properties": props}


def events(*features) -> bytes:
    return json.dumps({"type": "FeatureCollection", "features": list(features)}).encode()


POINTS = [(-161.0, -8.5, "11210600"), (-162.6, -8.9, "11211800"), (-164.0, -9.6, "11220600"), (-165.2, -10.5, "11221800"),
          (-166.0, -11.2, "11230600")]
CLASSES = ["HU", "HU", "TS", "TS"]
CONE = [[-164.0, -9.0], [-166.5, -10.4], [-166.3, -12.1], [-163.8, -10.2], [-164.0, -9.0]]


def geometry(points=POINTS, classes=CLASSES, issued="2026-11-22T06:00:00", cone=CONE, forecast_from=2, extra=()) -> bytes:
    """Segment i runs from point i to point i + 1; segments from ``forecast_from`` on are the forecast."""
    feats = []
    for i, (lon, lat, key) in enumerate(points):
        ring = [[lon + 0.2, lat], [lon, lat + 0.2], [lon - 0.2, lat], [lon, lat - 0.2], [lon + 0.2, lat]]
        feats.append({"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [ring]},
                      "properties": {"Class": f"Point_Polygon_Point_{i}", "featuretype": "PointRadii", "key": key, "polygondate": issued}})
    for i in range(len(points) - 1):
        (a, b, _), (c, d, _) = points[i], points[i + 1]
        feats.append({"type": "Feature", "geometry": {"type": "LineString", "coordinates": [[a, b], [c, d]]},
                      "properties": {"Class": f"Line_Line_{i}", "polygonlabel": classes[i], "forecast": i >= forecast_from, "polygondate": issued}})
    if cone is not None:
        feats.append({"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [cone]},
                      "properties": {"Class": "Poly_Cones", "polygonlabel": "Uncertainty Cones", "polygondate": issued}})
    return json.dumps({"type": "FeatureCollection", "features": [*feats, *extra]}).encode()


class TestEvents:
    def test_keeps_the_current_cyclones_only(self):
        rows = gdacs.current_events(json.loads(events(event(), event(eventid=7, name="OLD-26", current="false"))), now=NOW)
        assert [(r.eventid, r.episodeid, r.name) for r in rows] == [(1001350, 20, "XAVIER-26")]
        r = rows[0]
        assert (r.lat, r.lon, r.alert, r.agency, r.max_wind_kmh) == (-11.6, -167.6, "green", "JTWC", 241)
        assert r.countries == "Cook Islands, American Samoa"

    def test_an_event_that_is_not_a_cyclone_or_has_bad_ids_is_left_out(self):
        bad = [event(eventtype="EQ"), event(eventid="1; drop"), event(episodeid=-1), event(lat=95), event(name="<b>")]
        assert gdacs.current_events(json.loads(events(*bad)), now=NOW) == []

    def test_at_most_eight_and_the_strongest_alert_first(self):
        many = [event(eventid=i, name=f"S{i}-26", alertlevel="Red" if i == 5 else "Green") for i in range(1, 12)]
        rows = gdacs.current_events(json.loads(events(*many)), now=NOW)
        assert len(rows) == gdacs.MAX_CYCLONES and rows[0].eventid == 5

    def test_an_answer_that_is_not_a_feature_collection_is_refused(self):
        with pytest.raises(ValueError):
            gdacs.current_events({"error": "x"}, now=NOW)


class TestGeometry:
    def test_track_forecast_and_cone(self):
        g = gdacs.read_geometry(json.loads(geometry()), now=NOW)
        assert g is not None
        assert g.issued == datetime(2026, 11, 22, 6, tzinfo=UTC)
        assert [(p["at"], p["class"]) for p in g.track] == [
            ("2026-11-21T06:00:00Z", "HU"), ("2026-11-21T18:00:00Z", "HU"), ("2026-11-22T06:00:00Z", "TS")]
        assert [p["at"] for p in g.forecast] == ["2026-11-22T18:00:00Z", "2026-11-23T06:00:00Z"]
        assert g.forecast[-1]["class"] == "TS"
        assert g.cone is not None and g.cone[0][0][0] == g.cone[0][0][-1]  # polygons, rings, vertices

    def test_a_point_key_across_new_year_takes_the_year_before_or_after(self):
        pts = [(-161.0, -8.5, "12311800"), (-162.6, -8.9, "01010600"), (-164.0, -9.6, "01011800")]
        g = gdacs.read_geometry(json.loads(geometry(points=pts, classes=["TS", "TS"], issued="2027-01-01T06:00:00", forecast_from=1)),
                                now=datetime(2027, 1, 1, 5, tzinfo=UTC))
        assert g is not None and g.track[0]["at"] == "2026-12-31T18:00:00Z"

    def test_times_out_of_order_or_a_count_that_does_not_add_up_give_no_geometry(self):
        shuffled = [POINTS[0], POINTS[2], POINTS[1], *POINTS[3:]]
        assert gdacs.read_geometry(json.loads(geometry(points=shuffled)), now=NOW) is None
        broken = json.loads(geometry())
        broken["features"] = [f for f in broken["features"] if f["properties"]["Class"] != "Point_Polygon_Point_4"]
        assert gdacs.read_geometry(broken, now=NOW) is None

    def test_segments_numbered_by_class_not_along_the_path_are_read_by_time(self):
        payload = json.loads(geometry())
        order = {"Line_Line_0": "Line_Line_3", "Line_Line_1": "Line_Line_0", "Line_Line_2": "Line_Line_1", "Line_Line_3": "Line_Line_2"}
        for f in payload["features"]:
            f["properties"]["Class"] = order.get(f["properties"]["Class"], f["properties"]["Class"])
            if f["properties"]["Class"].startswith("Line_Line_"):
                f["properties"]["forecast"] = False  # GDACS leaves some forecast segments unflagged
        g = gdacs.read_geometry(payload, now=NOW)
        assert g is not None and len(g.track) == 3 and len(g.forecast) == 2
        assert [p["class"] for p in g.track] == ["HU", "HU", "TS"]

    def test_a_point_with_no_coordinates_leaves_that_storm_out_not_the_feed(self):
        broken = json.loads(geometry())
        broken["features"][0]["geometry"]["coordinates"] = []
        feed = gdacs.build(events(event()), {1001350: json.dumps(broken).encode()}, now=NOW)
        assert feed["records"][0]["track"] == [] and feed["partial"] == ["the track and cone of XAVIER-26"]

    def test_a_cone_offered_but_unreadable_is_named(self):
        off_earth = [[200.0, -9.0], [201.0, -10.0], [200.0, -11.0], [200.0, -9.0]]
        feed = gdacs.build(events(event()), {1001350: geometry(cone=off_earth)}, now=NOW)
        assert feed["records"][0]["cone"] is None and feed["partial"] == ["the cone of XAVIER-26 (offered, but not readable)"]
        assert gdacs.build(events(event()), {1001350: geometry(cone=None)}, now=NOW)["partial"] == []

    def test_a_wind_that_rounds_to_the_page_s_limit_is_not_kept(self):
        [r] = gdacs.current_events(json.loads(events(event(severitydata={"severity": 499.7, "severityunit": "km/h"}))), now=NOW)
        assert r.max_wind_kmh is None

    def test_no_cone_is_said_as_none(self):
        g = gdacs.read_geometry(json.loads(geometry(cone=None)), now=NOW)
        assert g is not None and g.cone is None


class TestWindow:
    @pytest.mark.parametrize(("hour", "minute", "inside"), [(3, 59, False), (4, 0, True), (6, 44, True), (6, 45, False), (12, 0, False)])
    def test_only_between_four_and_a_quarter_to_seven_utc(self, hour, minute, inside):
        assert gdacs.in_window(datetime(2026, 11, 22, hour, minute, tzinfo=UTC)) is inside

    def test_fetch_refuses_outside_the_window_without_asking(self):
        def answer(request: httpx.Request) -> httpx.Response:
            raise AssertionError("nothing may be asked outside GDACS's visiting hours")

        with httpx.Client(transport=httpx.MockTransport(answer)) as client, pytest.raises(gdacs.OutsideWindow):
            gdacs.fetch(client, now=datetime(2026, 11, 22, 12, tzinfo=UTC), sleep=lambda s: None)

    def test_fetch_asks_once_a_minute_the_list_then_each_cyclone(self):
        asked, waits = [], []

        def answer(request: httpx.Request) -> httpx.Response:
            asked.append(request.url.path)
            if "geteventlist" in request.url.path:
                return httpx.Response(200, content=events(event(), event(eventid=1001351, episodeid=13, name="AKVAN-26")))
            if request.url.params["eventid"] == "1001351":
                return httpx.Response(500)
            return httpx.Response(200, content=geometry())

        with httpx.Client(transport=httpx.MockTransport(answer)) as client:
            listing, geoms = gdacs.fetch(client, now=NOW, sleep=waits.append)
        assert len(asked) == 3 and waits == [gdacs.PAUSE_S, gdacs.PAUSE_S]
        assert geoms[1001350] is not None and geoms[1001351] is None and listing


class TestBuild:
    def test_writes_each_cyclone_with_its_track_cone_and_report(self):
        feed = gdacs.build(events(event()), {1001350: geometry()}, now=NOW)
        validate(feed, "cyclones-gdacs")
        [c] = feed["records"]
        assert c["id"] == "gdacs-1001350" and c["name"] == "XAVIER-26" and c["issued"] == "2026-11-22T06:00:00Z"
        assert c["report"] == "https://www.gdacs.org/report.aspx?eventid=1001350&episodeid=20&eventtype=TC"
        assert len(c["track"]) == 3 and len(c["forecast"]) == 2 and c["cone"]
        assert "automatic" in feed["attribution"].lower()
        assert feed["partial"] == []

    def test_a_cyclone_whose_geometry_failed_keeps_its_place_and_the_feed_is_partial(self):
        feed = gdacs.build(events(event(), event(eventid=1001351, episodeid=13, name="AKVAN-26", lon=84.7, lat=17.2)),
                           {1001350: geometry(), 1001351: None}, now=NOW)
        akvan = next(c for c in feed["records"] if c["name"] == "AKVAN-26")
        assert akvan["track"] == [] and akvan["cone"] is None and akvan["issued"] is None
        assert feed["partial"] == ["the track and cone of AKVAN-26"]

    def test_no_cyclone_anywhere_is_a_feed_too(self):
        assert gdacs.build(events(), {}, now=NOW)["records"] == []


def test_the_committed_sample_is_a_gdacs_cyclones_feed():
    feed = json.loads(SAMPLE.read_text())
    validate(feed, "cyclones-gdacs")
    assert 1 <= len(feed["records"]) <= gdacs.MAX_CYCLONES
    assert any(c["cone"] for c in feed["records"])
