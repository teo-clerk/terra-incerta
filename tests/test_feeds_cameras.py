"""The road cameras' list (fusion phase 8, stage 1): Fintraffic's road weather cameras from Digitraffic's station
list (one request), kept as columns the page draws and opens: the camera's id, its place and road taken from its name,
its position and the views it takes. No picture is ever fetched by the job. New code: God's Eye View does not read
Digitraffic's cameras."""

import json
from datetime import UTC, datetime
from pathlib import Path

import pytest

from eoatlas.feeds import cameras
from eoatlas.feeds.envelope import validate

NOW = datetime(2026, 11, 23, 4, 0, tzinfo=UTC)
FIXTURE = Path("tests/fixtures/digitraffic/weathercam-stations-2026-11-23.json")
SAMPLE = Path("web/public/data/feeds/cameras.json")


def station(id_="C01503", name="kt51_Inkoo", lon=23.99616, lat=60.05374, status="GATHERING", presets=None) -> dict:
    presets = presets if presets is not None else [{"id": f"{id_}01", "inCollection": True}, {"id": f"{id_}02", "inCollection": True}]
    return {"type": "Feature", "id": id_, "geometry": {"type": "Point", "coordinates": [lon, lat, 0.0]},
            "properties": {"id": id_, "name": name, "collectionStatus": status, "presets": presets, "state": None}}


def answer(*features) -> bytes:
    return json.dumps({"type": "FeatureCollection", "dataUpdatedTime": "2026-11-22T19:18:39Z", "features": list(features)}).encode()


@pytest.mark.parametrize(("raw", "road", "place"), [
    ("kt51_Inkoo", 51, "Inkoo"),
    ("vt2_Karkkila_Korpi", 2, "Karkkila Korpi"),
    ("st101_Turvesuontie", 101, "Turvesuontie"),
    ("vt12 Hollola Hämeenkoski", 12, "Hollola Hämeenkoski"),
    (" vt22_Muhos_Kosulankylä", 22, "Muhos Kosulankylä"),
    ("vt_21_Ylitornio_Aavasaksa", 21, "Ylitornio Aavasaksa"),
    ("Tie 170 Vuosaari Itäväylä", 170, "Vuosaari Itäväylä"),
    ("Tie 103 Vuosaari, Niinisaarentie", 103, "Vuosaari, Niinisaarentie"),
    ("Åland_Eckerö", None, "Åland Eckerö"),
    ("Vuosaaren_varareitti_kam1", None, "Vuosaaren varareitti kam1"),
])
def test_the_road_and_the_place_come_from_the_name(raw, road, place):
    assert cameras.road_and_place(raw) == (road, place)


def test_a_name_keeps_only_printable_characters_and_ascii_digits_name_a_road():
    assert cameras.road_and_place("kt51_In\u00adkoo\u2060") == (51, "Inkoo")
    assert cameras.road_and_place("kt51_Inkoo\nTenhola") == (51, "Inkoo Tenhola")
    assert cameras.road_and_place("kt51_Inkoo\ue000")[1] == "Inkoo"
    assert cameras.road_and_place("kt\u0665\u0661_Inkoo") == (None, "kt\u0665\u0661 Inkoo")
    assert cameras._camera(station(id_="C\u0661\u0662\u0663\u0664\u0665")) is None


def test_a_name_with_nothing_readable_has_no_place():
    assert cameras.road_and_place("  __  ") == (None, None)
    assert cameras.road_and_place(None) == (None, None)
    assert cameras.road_and_place("vt4_" + "x" * 200)[1] == "x" * cameras.PLACE_LEN


def test_the_real_list_keeps_gathering_cameras_with_a_view_and_leaves_out_the_test_ones():
    records = cameras.columns(FIXTURE.read_bytes(), min_cameras=1)
    names = dict(zip(records["id"], records["name"], strict=True))
    assert len(records["id"]) == 9
    assert "Oulu Arkala B5100i" not in names.values()  # TEST_ ...
    assert "VUO SAT" not in names.values()  # removed for now, so not gathering
    assert records["id"] == sorted(records["id"])
    i = records["id"].index("C01503")
    assert (records["name"][i], records["road"][i], records["lat"][i], records["lon"][i]) == ("Inkoo", 51, 60.0537, 23.9962)
    assert records["views"][i] == ["C0150301", "C0150302", "C0150309"]
    assert {len(records[k]) for k in cameras.COLUMNS} == {9}


def test_a_view_out_of_collection_or_of_another_camera_or_odd_is_left_out_and_a_camera_without_views_too():
    records = cameras.columns(answer(
        station(presets=[{"id": "C0150301", "inCollection": True}, {"id": "C0150302", "inCollection": False},
                         {"id": "C0999901", "inCollection": True}, {"id": "C01503x1", "inCollection": True},
                         {"id": "C0150309", "inCollection": "yes"}]),
        station(id_="C01504", presets=[{"id": "C0150401", "inCollection": False}]),
        *[station(id_=f"C02{n:03d}", lat=61.0 + n / 100) for n in range(cameras.MIN_CAMERAS)],
    ))
    i = records["id"].index("C01503")
    assert records["views"][i] == ["C0150301"]
    assert "C01504" not in records["id"]


@pytest.mark.parametrize("odd", [
    station(id_="C1503"), station(id_="X01503"), station(lat=52.5, lon=13.4), station(lat=float("nan")),
    station(lat="60.1"), station(lat=True), station(name=7), station(status="REMOVED_TEMPORARILY"),
    {"type": "Feature", "id": "C01503", "geometry": None, "properties": {}}, None, "C01503",
])
def test_an_odd_station_is_left_out_not_fatal(odd):
    fine = [station(id_=f"C02{n:03d}", lat=61.0 + n / 100) for n in range(cameras.MIN_CAMERAS)]
    records = cameras.columns(answer(odd, *fine))
    assert "C01503" not in records["id"]
    assert len(records["id"]) == cameras.MIN_CAMERAS


def test_too_few_cameras_or_no_list_is_refused_so_the_last_file_is_kept():
    with pytest.raises(ValueError, match="cameras"):
        cameras.columns(answer(station()))
    with pytest.raises(ValueError):
        cameras.columns(b"<html>busy</html>")
    with pytest.raises(ValueError):
        cameras.columns(json.dumps({"features": "none"}).encode())


def test_a_repeated_camera_is_kept_once():
    fine = [station(id_=f"C02{n:03d}", lat=61.0 + n / 100) for n in range(cameras.MIN_CAMERAS)]
    records = cameras.columns(answer(station(), station(), *fine))
    assert records["id"].count("C01503") == 1


def test_build_writes_a_checked_file_with_the_credit_digitraffic_asks_for():
    fine = [station(id_=f"C02{n:03d}", lat=61.0 + n / 100) for n in range(cameras.MIN_CAMERAS)]
    data = cameras.build(answer(station(), *fine), now=NOW)
    validate(data, "cameras")
    assert data["attribution"] == "Source: Fintraffic / digitraffic.fi, license CC 4.0 BY"
    assert data["true_at"] == data["generated"] == "2026-11-23T04:00:00Z"
    assert set(data["records"]) == set(cameras.COLUMNS)


def test_the_committed_sample_is_the_real_list_built_by_the_job():
    data = json.loads(SAMPLE.read_text())
    validate(data, "cameras")
    records = data["records"]
    assert 700 <= len(records["id"]) <= 900
    assert len(set(records["id"])) == len(records["id"])
    assert SAMPLE.stat().st_size < cameras.MAX_FILE_BYTES
    assert all(cameras.LAT_RANGE[0] <= lat <= cameras.LAT_RANGE[1] for lat in records["lat"])
