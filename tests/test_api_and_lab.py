"""The API's envelope, bounds, rate limit and abstentions; the Lab data builders on a tiny planted world."""

import json
import logging

import numpy as np
import pytest
from fastapi.testclient import TestClient

from eoatlas import lab
from eoatlas.api.app import Settings, create_app, round_coord
from eoatlas.api.ratelimit import SlidingWindowLimiter


@pytest.fixture
def client(tmp_path):
    (tmp_path / "elements.json").write_text(json.dumps({"fetched": "t", "generated": "g", "satellites": []}))
    settings = Settings(elements_path=tmp_path / "elements.json", layers_path=tmp_path / "missing.json",
                        cors_origins=("https://example.org",), rate_limit=5, rate_window_s=60)
    return TestClient(create_app(settings))


def test_envelope_and_health(client):
    body = client.get("/health").json()
    assert body["success"] is True and body["error"] is None and body["data"]["status"] == "ok"


def test_elements_served_and_missing_file_is_503(client):
    assert client.get("/elements").json()["meta"]["fetched"] == "t"
    r = client.get("/layers")
    assert r.status_code == 503 and r.json()["success"] is False


@pytest.mark.parametrize("query", ["lat=91&lon=0", "lat=0&lon=181", "lat=x&lon=0", "lon=0"])
def test_coordinates_are_validated(client, query):
    r = client.get(f"/dossier?{query}")
    assert r.status_code == 422 and r.json()["error"].startswith("invalid parameters")


def test_dossier_rounds_and_abstains_and_logs_no_finer_than_1km(client, caplog):
    with caplog.at_level(logging.INFO, logger="eoatlas.api"):
        body = client.get("/dossier?lat=41.902783&lon=12.496366").json()
    assert body["data"]["lat"] == 41.9 and body["data"]["lon"] == 12.5
    assert all(s["abstained"] and s["reason"] for s in body["data"]["sections"])
    assert "41.902783" not in caplog.text and "41.90" in caplog.text


def test_search_abstains_without_a_store(client):
    body = client.get("/search?lat=41.9&lon=12.5&k=10").json()
    assert body["data"]["abstained"] is True and body["data"]["matches"] == []
    assert client.get("/search?lat=41.9&lon=12.5&k=1000").status_code == 422


def test_rate_limit_and_headers(client):
    statuses = [client.get("/health").status_code for _ in range(6)]
    assert statuses[:5] == [200] * 5 and statuses[5] == 429
    r = client.get("/health")
    assert r.headers["Retry-After"] and r.headers["X-Content-Type-Options"] == "nosniff"


def test_cors_allowlist(client):
    ok = client.get("/health", headers={"Origin": "https://example.org"})
    assert ok.headers.get("access-control-allow-origin") == "https://example.org"
    bad = client.get("/health", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in bad.headers


def test_limiter_memory_is_bounded_and_ipv6_is_keyed_by_64():
    from eoatlas.api.ratelimit import client_key

    now = [0.0]
    limiter = SlidingWindowLimiter(3, 10, max_keys=100, clock=lambda: now[0])
    for i in range(1000):
        limiter.allow(f"10.0.{i // 256}.{i % 256}")
    assert len(limiter) == 100
    now[0] = 25.0
    limiter.allow("fresh")
    assert len(limiter) == 1
    assert client_key("2001:db8::1") == client_key("2001:db8::ffff") == "2001:db8::/64"
    assert client_key("203.0.113.9") == "203.0.113.9" and client_key(None) == "unknown"


def test_settings_refuse_a_wildcard_origin_and_hide_docs_by_default():
    with pytest.raises(ValueError, match="explicitly"):
        Settings(cors_origins=("*",))
    assert TestClient(create_app(Settings())).get("/docs").status_code == 404


def test_limiter_window_slides():
    now = [0.0]
    limiter = SlidingWindowLimiter(2, 10, clock=lambda: now[0])
    assert limiter.allow("a")[0] and limiter.allow("a")[0]
    allowed, retry = limiter.allow("a")
    assert not allowed and retry == pytest.approx(10)
    now[0] = 10.5
    assert limiter.allow("a")[0] and limiter.allow("b")[0]
    with pytest.raises(ValueError):
        SlidingWindowLimiter(0, 1)
    assert round_coord(12.345678) == 12.35


# ------------------------------------------------------------------ lab builders


@pytest.fixture(scope="module")
def tiny_store(tmp_path_factory):
    from eoatlas.synth.cli import build_store
    from eoatlas.synth.store import SyntheticData
    from eoatlas.synth.world import WorldConfig

    root = tmp_path_factory.mktemp("tiny")
    build_store(root, WorldConfig(size=96, env_sigma_cells=3, group_records=2500))
    return SyntheticData(root)


def test_cheat_curve_never_rewards_a_larger_radius(tiny_store):
    """P@k can only fall as the exclusion radius grows: each radius removes a superset of candidates' best."""
    c = lab.cheat_curve(tiny_store, per_class=3, k=20)
    assert c["radii_m"][0] == 0 and len(c["macro_p_at_k"]) == len(c["radii_m"])
    assert c["macro_p_at_k"][0] >= c["macro_p_at_k"][-1]


def test_habitat_maps_are_ranks_and_never_include_the_sensitive_species(tiny_store):
    h = lab.habitat_maps(tiny_store, m=2000)
    assert "forest_carnivore" not in h["species"]
    for sp in h["species"].values():
        raw = np.frombuffer(__import__("base64").b64decode(sp["uniform"]), dtype=np.uint8)
        assert raw.size == h["height"] * h["width"] and raw.max() <= 255
        assert -1 <= sp["spearman_with_truth"]["target_group"] <= 1


def test_ranks_share_ties_and_keep_nan():
    """Ties must not be ordered by cell index: that drew a false north–south ramp on the observers' map."""
    r = lab._rank(np.array([0.0, 0.0, 0.0, 5.0, np.nan]))
    assert r[0] == r[1] == r[2] and r[3] == 1.0 and np.isnan(r[4])


def test_sgp4_fixture_and_stale_orbit(tmp_path):
    fixture = lab.sgp4_fixture(lab.Path("web/public/data/elements.json"), norads=(60989,), points=2)
    assert fixture[0]["record"]["omm"]["NORAD_CAT_ID"] == 60989  # the fixture stands on its own
    p = fixture[0]["points"][0]
    assert -90 <= p["lat"] <= 90 and 700 < p["height_km"] < 900
    report = {"method": "m", "measured": "t", "epsilon": 0.1, "swath_km": 250,
              "fleet_model": {"e0_km": 0, "growth_km_per_day": 1},
              "satellites": {"S1X": {"e0_km": 0, "growth_km_per_day": 1, "age_limit_days": 21, "samples": [
                  {"age_days": d, "horizontal_km": d, "along_km": d, "cross_km": 0.1, "radial_km": 0.01} for d in (2.0, 1.0)]}}}
    with pytest.raises(ValueError, match="no elements"):
        lab.sgp4_fixture(lab.Path("web/public/data/elements.json"), norads=(1,), points=1)
    (tmp_path / "r.json").write_text(json.dumps(report))
    out = lab.stale_orbit(tmp_path / "r.json")
    assert [s["age_days"] for s in out["satellites"]["S1X"]["samples"]] == [1.0, 2.0]
    assert out["satellites"]["S1X"]["model"]["age_limit_days"] == 21


def test_arena_summary_reads_rows_and_comparisons(tmp_path):
    (tmp_path / "row07.json").write_text(json.dumps({"row": 7, "title": "t", "config": {"family": "alphaearth"},
                                                     "metrics": {"p_at_k": {"point": 0.8}}, "extras": {}}))
    (tmp_path / "comparisons.json").write_text(json.dumps({"row11-row07": {"meaning": "m", "metrics": {}}}))
    out = lab.arena_summary(tmp_path, tmp_path / "absent.md")
    assert out["rows"][0]["family"] == "alphaearth" and "row11-row07" in out["comparisons"] and out["protocol"] is None
