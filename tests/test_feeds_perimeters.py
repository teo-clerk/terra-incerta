"""The perimeters feed (fusion phase 4, stage 2): the United States' current wildfire perimeters from NIFC's WFIGS
service, one record per incident, its outline rounded and simplified, one bad incident never blanking the rest. The
first four tests follow God's Eye View's src/layers/perimeters/records.test.mjs."""

import json
from datetime import UTC, datetime
from pathlib import Path

import httpx
import pytest

from eoatlas.feeds import perimeters as pm
from eoatlas.feeds.envelope import validate

NOW = datetime(2026, 11, 22, 12, tzinfo=UTC)
SAMPLE = Path("web/public/data/feeds/perimeters.json")
RING = [[-108.1, 35.2], [-108.0, 35.2], [-108.0, 35.3], [-108.1, 35.2]]
DISCOVERED = int(datetime(2026, 11, 10, tzinfo=UTC).timestamp() * 1000)
UPDATED = int(datetime(2026, 11, 21, 18, tzinfo=UTC).timestamp() * 1000)


def feature(geometry=None, **props) -> dict:
    base = {
        "poly_IncidentName": "Fixture Fire", "attr_UniqueFireIdentifier": "2026-NMGNF-000123", "attr_IncidentSize": 512.5,
        "poly_GISAcres": 498.2, "attr_PercentContained": 40, "attr_POOState": "US-NM", "attr_IncidentTypeCategory": "WF",
        "attr_FireDiscoveryDateTime": DISCOVERED, "poly_DateCurrent": UPDATED, "attr_FireCause": "Natural",
        "attr_TotalIncidentPersonnel": 380, "attr_CpxName": "ROWE CREEK COMPLEX",
    }
    return {"type": "Feature", "id": 1, "geometry": geometry or {"type": "Polygon", "coordinates": [RING]}, "properties": {**base, **props}}


class TestNormalise:
    def test_one_record_per_incident_with_its_polygons(self):
        multi = feature({"type": "MultiPolygon", "coordinates": [[RING], [RING]]}, attr_UniqueFireIdentifier="2026-AZASF-000456")
        rows = pm.normalise({"features": [feature(), multi]}, now=NOW)
        assert len(rows) == 2
        assert rows[0] == {
            "id": "2026-NMGNF-000123", "name": "Fixture Fire", "acres": 512.5, "mapped_acres": 498.2, "contained": 40,
            "state": "NM", "kind": "WF", "discovered": "2026-11-10T00:00:00Z", "updated": "2026-11-21T18:00:00Z",
            "cause": "Natural", "personnel": 380, "complex": "ROWE CREEK COMPLEX", "centre": [-108.05, 35.225],
            "polygons": [[RING]],
        }
        assert len(rows[1]["polygons"]) == 2

    def test_a_missing_unique_identifier_falls_back_to_the_feature_id(self):
        [row] = pm.normalise({"features": [feature(attr_UniqueFireIdentifier=None)]}, now=NOW)
        assert row["id"] == "1"

    def test_absent_attributes_are_null(self):
        nulls = {k: None for k in ("poly_IncidentName", "attr_IncidentSize", "poly_GISAcres", "attr_PercentContained", "attr_POOState",
                                   "attr_IncidentTypeCategory", "attr_FireDiscoveryDateTime", "poly_DateCurrent", "attr_FireCause",
                                   "attr_TotalIncidentPersonnel", "attr_CpxName")}
        [row] = pm.normalise({"features": [feature(**nulls)]}, now=NOW)
        assert {k: v for k, v in row.items() if k not in ("id", "polygons", "centre")} == {
            "name": None, "acres": None, "mapped_acres": None, "contained": None, "state": None, "kind": None,
            "discovered": None, "updated": None, "cause": None, "personnel": None, "complex": None}

    def test_an_answer_that_is_not_a_feature_collection_is_refused_whole(self):
        for payload in (None, {}, {"features": None}, {"features": {}}):
            with pytest.raises(ValueError):
                pm.normalise(payload, now=NOW)

    def test_a_bad_incident_is_left_out_and_the_rest_kept(self):
        bad = [
            feature(None) | {"geometry": None},
            feature({"type": "Point", "coordinates": [0, 1]}),
            feature({"type": "Polygon", "coordinates": [[[0, 0], [1, 1]]]}),
            feature({"type": "Polygon", "coordinates": [[[0, 0], [500, 1], [1, 2], [0, 0]]]}),
            feature() | {"properties": "x"},
        ]
        good = feature(attr_UniqueFireIdentifier="good")
        rows = pm.normalise({"features": [*bad, good]}, now=NOW)
        assert [r["id"] for r in rows] == ["good"]

    def test_the_same_incident_twice_is_kept_once(self):
        assert len(pm.normalise({"features": [feature(), feature()]}, now=NOW)) == 1

    def test_a_large_outline_is_simplified_to_its_cap(self):
        import math
        n = 6_000
        ring = [[-108 + 0.1 * math.cos(2 * math.pi * i / n), 35 + 0.1 * math.sin(2 * math.pi * i / n)] for i in range(n)]
        ring.append(ring[0])
        [row] = pm.normalise({"features": [feature({"type": "Polygon", "coordinates": [ring]})]}, now=NOW)
        assert sum(len(r) for poly in row["polygons"] for r in poly) <= pm.MAX_VERTICES

    def test_a_fire_of_a_few_hundred_square_metres_keeps_its_outline(self):
        tiny = [[-90.0, 45.0], [-90.0003, 45.0], [-90.0003, 45.0002], [-90.0, 45.0]]
        [row] = pm.normalise({"features": [feature({"type": "Polygon", "coordinates": [tiny]})]}, now=NOW)
        assert row["polygons"] == [[tiny]]

    def test_a_fire_smaller_than_the_outline_s_precision_keeps_its_centre(self):
        speck = [[-89.95401, 45.97201], [-89.95402, 45.97201], [-89.95402, 45.97202], [-89.95401, 45.97201]]
        [row] = pm.normalise({"features": [feature({"type": "Polygon", "coordinates": [speck]})]}, now=NOW)
        assert row["polygons"] == [] and row["centre"] == [-89.954, 45.972]

    def test_text_is_cut_and_the_percentage_kept_only_from_0_to_100(self):
        [row] = pm.normalise({"features": [feature(poly_IncidentName="x" * 400, attr_PercentContained=140)]}, now=NOW)
        assert len(row["name"]) <= 120 and row["contained"] is None


class TestPageLimits:
    def test_an_area_the_page_would_refuse_and_a_kind_that_is_not_a_word_are_left_out(self):
        [row] = pm.normalise({"features": [feature(attr_IncidentSize=999_999_999, attr_IncidentTypeCategory=["WF"])]}, now=NOW)
        assert row["acres"] is None and row["kind"] is None and row["mapped_acres"] == 498.2

    def test_more_than_the_page_takes_keeps_the_largest_and_says_so(self):
        feats = [feature(attr_UniqueFireIdentifier=f"2026-NMGNF-{i:06d}", attr_IncidentSize=float(i), poly_GISAcres=None)
                 for i in range(1, pm.MAX_PERIMETERS + 6)]
        records, notes = pm.read({"features": feats}, now=NOW)
        assert len(records) == pm.MAX_PERIMETERS and records[0]["acres"] == pm.MAX_PERIMETERS + 5
        assert notes == [f"the 5 smallest of {pm.MAX_PERIMETERS + 5} (the {pm.MAX_PERIMETERS} largest are kept)"]

    def test_an_outline_too_detailed_to_simplify_is_left_out_and_counted(self):
        ring = [[-105.0 + 1e-5 * i, 35.0 + 1e-5 * (i % 7)] for i in range(pm.MAX_RAW_VERTICES + 10)]
        ring.append(ring[0])
        huge = feature({"type": "Polygon", "coordinates": [ring]}, attr_UniqueFireIdentifier="2026-NMGNF-999999")
        records, notes = pm.read({"features": [feature(), huge]}, now=NOW)
        assert len(records) == 1 and notes == ["1 malformed, repeated or too detailed to draw"]


class TestFetch:
    def test_follows_pages_while_the_service_says_there_are_more(self):
        asked = []

        def answer(request: httpx.Request) -> httpx.Response:
            offset = int(request.url.params.get("resultOffset", "0"))
            asked.append(offset)
            more = offset == 0
            return httpx.Response(200, json={"type": "FeatureCollection", "features": [feature(attr_UniqueFireIdentifier=f"f{offset}")],
                                             "properties": {"exceededTransferLimit": more}})

        with httpx.Client(transport=httpx.MockTransport(answer)) as client:
            payload = pm.fetch(client)
        assert asked == [0, 1]
        assert len(payload["features"]) == 2

    def test_asks_only_the_fields_it_keeps_and_generalised_outlines(self):
        seen = {}

        def answer(request: httpx.Request) -> httpx.Response:
            seen.update(request.url.params)
            return httpx.Response(200, json={"type": "FeatureCollection", "features": []})

        with httpx.Client(transport=httpx.MockTransport(answer)) as client:
            pm.fetch(client)
        assert seen["f"] == "geojson" and seen["outSR"] == "4326" and seen["maxAllowableOffset"] == "0.001"
        assert set(seen["outFields"].split(",")) == set(pm.FIELDS)


class TestBuild:
    def test_writes_a_perimeters_feed(self):
        feed = pm.build({"features": [feature()]}, now=NOW)
        validate(feed, "perimeters")
        assert feed["attribution"] == "Fire perimeters: NIFC, WFIGS interagency perimeters"
        assert feed["records"][0]["id"] == "2026-NMGNF-000123"

    def test_an_answer_with_no_perimeter_is_refused_so_the_last_file_is_kept(self):
        # Far likelier an outage than a country without a fire; the page says the kept file's age.
        with pytest.raises(ValueError, match="no perimeter"):
            pm.build({"features": []}, now=NOW)


def test_the_committed_sample_is_a_perimeters_feed():
    feed = json.loads(SAMPLE.read_text())
    validate(feed, "perimeters")
    assert 20 <= len(feed["records"]) <= pm.MAX_PERIMETERS
    assert all(sum(len(r) for poly in rec["polygons"] for r in poly) <= pm.MAX_VERTICES for rec in feed["records"])
