"""The Natural Earth plumbing refuses bad input instead of shipping it."""

import json
import math

import pytest

from eoatlas.naturalearth import NE_COMMIT, PUBLIC_FILE_MODE, features_of, ne_url, on_globe, write_json_atomic


def test_the_source_is_pinned_to_a_commit_not_a_branch():
    assert NE_COMMIT in ne_url("x.geojson") and "/master/" not in ne_url("x.geojson")


@pytest.mark.parametrize("collection", [None, [], {"type": "FeatureCollection"}, {"features": "nope"}])
def test_anything_but_a_feature_collection_is_refused(collection):
    with pytest.raises(ValueError):
        features_of(collection)


def test_an_empty_or_truncated_collection_is_refused():
    with pytest.raises(ValueError, match="at least 3"):
        features_of({"features": [{}, {}]}, minimum=3)
    assert len(features_of({"features": [{}, {}, {}]}, minimum=3)) == 3


@pytest.mark.parametrize("lat, lon, ok", [(0, 0, True), (90, -180, True), (91, 0, False), (0, 181, False),
                                          (math.nan, 0, False), (0, math.inf, False)])
def test_only_finite_positions_on_the_globe_pass(lat, lon, ok):
    assert on_globe(lat, lon) is ok


def test_writes_are_atomic_and_never_contain_nan(tmp_path):
    target = tmp_path / "deep" / "out.json"
    write_json_atomic(target, {"a": [1, 2]})
    assert json.loads(target.read_text(encoding="utf-8")) == {"a": [1, 2]}
    with pytest.raises(ValueError):
        write_json_atomic(target, {"a": math.nan})
    assert json.loads(target.read_text(encoding="utf-8")) == {"a": [1, 2]}  # the old file survives
    assert [p.name for p in target.parent.iterdir()] == ["out.json"]  # no temp file left behind


def test_written_files_are_readable_by_the_web_server(tmp_path):
    out = tmp_path / "d" / "x.json"
    write_json_atomic(out, {"a": 1})
    assert out.stat().st_mode & 0o777 == PUBLIC_FILE_MODE
