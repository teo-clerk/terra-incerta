"""The offline place index the globe's search box reads: compact, sorted by size, and honest about its source."""

import pytest

from eoatlas.places import compact_places


def feature(name: str, country: str, lat: float, lon: float, pop: int, **extra) -> dict:
    props = {"name": name, "adm0name": country, "latitude": lat, "longitude": lon, "pop_max": pop, **extra}
    return {"type": "Feature", "properties": props, "geometry": {"type": "Point", "coordinates": [lon, lat]}}


def test_places_are_compacted_to_name_country_position_and_population_largest_first():
    out = compact_places([feature("Frascati", "Italy", 41.8081, 12.6806, 21_000),
                          feature("Rome", "Italy", 41.8964, 12.4833, 3_339_000)])
    assert out["places"] == [["Rome", "Italy", 41.896, 12.483, 3339000], ["Frascati", "Italy", 41.808, 12.681, 21000]]
    assert "Natural Earth" in out["source"] and out["licence"] == "Public domain"


def test_unusable_records_are_dropped_and_duplicates_kept_once():
    out = compact_places([
        feature("", "Italy", 1.0, 1.0, 10),
        feature("Nowhere", "X", 95.0, 1.0, 10),
        feature("Naples", "Italy", 40.85, 14.27, 2_000_000),
        feature("Naples", "Italy", 40.85, 14.27, 2_000_000),
        feature("Naples", "United States of America", 26.14, -81.79, 20_000),
    ])
    assert [p[:2] for p in out["places"]] == [["Naples", "Italy"], ["Naples", "United States of America"]]


def test_a_negative_population_is_read_as_unknown_not_as_a_number():
    out = compact_places([feature("Tiny", "Chile", -50.0, -70.0, -99)])
    assert out["places"][0][4] == 0


@pytest.mark.parametrize("bad", [{"type": "FeatureCollection"}, {"features": "nope"}])
def test_a_feed_without_features_is_refused(bad):
    from eoatlas.places import features_of

    with pytest.raises(ValueError, match="features"):
        features_of(bad)


def test_a_nan_or_off_globe_position_is_dropped_not_shipped():
    out = compact_places([feature("Nan", "X", float("nan"), 1.0, 5), feature("Far", "X", 0.0, 200.0, 5),
                          feature("Ok", "X", 1.0, 1.0, 5)])
    assert [r[0] for r in out["places"]] == ["Ok"]
