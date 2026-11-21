"""The globe's own names and borders: compact, decodable, and from public-domain Natural Earth."""

import math

import pytest

from eoatlas.basemap import SEA_LABELS, build, compact_lines, country_labels, decode_line, encode_line


def line(coords: list[tuple[float, float]]) -> dict:
    return {"type": "Feature", "properties": {}, "geometry": {"type": "LineString", "coordinates": coords}}


def test_a_line_is_quantised_to_a_hundredth_of_a_degree_and_delta_encoded():
    encoded = encode_line([(12.346, 41.999), (12.356, 42.011), (12.357, 42.012)])
    assert encoded == [1235, 4200, 1, 1]  # the third point rounds onto the second and is dropped
    assert decode_line(encoded) == [(12.35, 42.0), (12.36, 42.01)]


def test_multilines_are_split_and_degenerate_lines_dropped():
    multi = {"type": "Feature", "properties": {}, "geometry": {"type": "MultiLineString", "coordinates": [
        [(0.0, 0.0), (1.0, 1.0)], [(5.0, 5.0), (5.001, 5.001)]]}}
    out = compact_lines([multi, line([(10.0, 10.0), (10.0, 11.0)]), {"geometry": None}])
    assert [decode_line(x) for x in out] == [[(0.0, 0.0), (1.0, 1.0)], [(10.0, 10.0), (10.0, 11.0)]]


def test_country_labels_keep_name_position_and_rank_most_prominent_first():
    features = [
        {"properties": {"NAME": "Fiji", "LABEL_X": 177.976, "LABEL_Y": -17.826, "LABELRANK": 6}},
        {"properties": {"NAME": "Italy", "LABEL_X": 11.076, "LABEL_Y": 44.732, "LABELRANK": 2}},
        {"properties": {"NAME": "", "LABEL_X": 0, "LABEL_Y": 0, "LABELRANK": 1}},
    ]
    assert country_labels(features) == [["Italy", 11.08, 44.73, 2], ["Fiji", 177.98, -17.83, 6]]


def test_country_labels_use_the_long_name_only_when_it_fits():
    def feature(short: str, long: str) -> dict:
        return {"properties": {"NAME": short, "NAME_LONG": long, "LABEL_X": 0.0, "LABEL_Y": 0.0, "LABELRANK": 3}}
    rows = country_labels([feature("Bosnia and Herz.", "Bosnia and Herzegovina"),
                           feature("Dem. Rep. Congo", "Democratic Republic of the Congo")])
    assert [r[0] for r in rows] == ["Bosnia and Herzegovina", "Dem. Rep. Congo"]


@pytest.mark.parametrize("name, lon, lat, rank", SEA_LABELS)
def test_sea_labels_are_on_the_globe(name, lon, lat, rank):
    assert name and abs(lon) <= 180 and abs(lat) <= 90 and rank in (1, 2, 3)


def test_positions_off_the_globe_or_nan_are_dropped():
    assert compact_lines([line([(0.0, 0.0), (math.nan, 1.0)]), line([(0.0, 0.0), (0.0, 95.0)])]) == []
    bad = [{"properties": {"NAME": "Nowhere", "LABEL_X": math.nan, "LABEL_Y": 0, "LABELRANK": 1}},
           {"properties": {"NAME": "Nowhere", "LABEL_X": "x", "LABEL_Y": 0, "LABELRANK": 1}}]
    assert country_labels(bad) == []


def test_the_built_file_has_every_part_the_page_reads():
    out = build({"borders": [line([(0.0, 0.0), (1.0, 1.0)])], "coastlines": [], "countries": []})
    assert set(out) >= {"source", "licence", "scale", "borders", "coastlines", "countries", "seas"}
    assert out["licence"] == "Public domain" and out["borders"] == [[0, 0, 100, 100]]
