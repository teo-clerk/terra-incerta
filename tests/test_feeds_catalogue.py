"""The catalogue feed: CelesTrak's groups joined into one columnar file, Starlink into its own."""

import json
import logging
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from eoatlas.feeds import catalogue as cat
from eoatlas.feeds import celestrak as ck
from eoatlas.feeds.envelope import validate

T0 = datetime(2026, 11, 22, 7, 50, tzinfo=UTC)
SAMPLES = Path(__file__).resolve().parents[1] / "web" / "public" / "data" / "feeds"
STARLINK_SAMPLE = Path(__file__).resolve().parents[1] / "web" / "src" / "catalogue" / "fixtures" / "starlink.json"


def omm(norad, name, epoch="2026-11-22T01:00:00.000000", **more):
    return {"NORAD_CAT_ID": norad, "OBJECT_NAME": name, "OBJECT_ID": f"2020-{norad:03d}A", "EPOCH": epoch,
            "MEAN_MOTION": 15.5, "ECCENTRICITY": 0.0005, "INCLINATION": 51.6, "RA_OF_ASC_NODE": 10.0,
            "ARG_OF_PERICENTER": 20.0, "MEAN_ANOMALY": 30.0, "BSTAR": 0.0001, "MEAN_MOTION_DOT": 0.00001,
            "MEAN_MOTION_DDOT": 0.0, **more}


def fetched(answers, times=None, failed=()):
    records = {ck.group_url(g): r for g, r in answers.items()}
    return ck.Fetched(records=records, times={u: (times or {}).get(u.split("GROUP=")[1].split("&")[0], T0) for u in records},
                      failed=tuple(ck.group_url(g) for g in failed), error=None)


def test_an_object_in_several_groups_is_listed_once_with_all_its_groups_and_its_newest_elements():
    f = fetched({"stations": [omm(25544, "ISS (ZARYA)")],
                 "visual": [omm(25544, "ISS (ZARYA)", epoch="2026-11-22T03:00:00.000000"), omm(5, "BRIGHT")]})
    files = cat.build(f, generated=T0)
    rec = files["catalogue"]["records"]
    assert rec["count"] == 2
    i = rec["norad"].index(25544)
    names = rec["groups"]
    assert [g for b, g in enumerate(names) if rec["bits"][i] & (1 << b)] == ["stations", "visual"]
    assert rec["epoch"][i] == int(datetime(2026, 11, 22, 3, tzinfo=UTC).timestamp() * 1000)
    assert rec["name"][i] == "ISS (ZARYA)"
    assert rec["cospar"][i] == "2020-25544A"


def test_columns_hold_what_sgp4_needs_and_are_all_as_long_as_the_count():
    files = cat.build(fetched({"geo": [omm(1, "A"), omm(2, "B")]}), generated=T0)
    rec = files["catalogue"]["records"]
    for column in cat.COLUMNS:
        assert len(rec[column]) == rec["count"] == 2
    assert rec["n"][0] == 15.5 and rec["i"][0] == 51.6 and rec["bstar"][0] == 0.0001


def test_starlink_goes_to_its_own_file_unless_it_is_in_another_group_too():
    f = fetched({"starlink": [omm(1, "STARLINK-1"), omm(2, "STARLINK-2")], "visual": [omm(2, "STARLINK-2")]})
    files = cat.build(f, generated=T0)
    assert files["starlink"]["records"]["norad"] == [1]
    assert files["catalogue"]["records"]["norad"] == [2]


def test_the_files_are_true_for_their_oldest_group_and_name_the_groups_kept_from_before():
    f = fetched({"geo": [omm(1, "A")], "galileo": [omm(2, "B")]},
                times={"geo": T0 - timedelta(hours=3)}, failed=("geo",))
    files = cat.build(f, generated=T0)
    c = files["catalogue"]
    validate(c, "catalogue")
    assert c["true_at"] == "2026-11-22T04:50:00Z"
    # geo failed this run (kept from three hours before); the groups never answered are partial too.
    assert "geo" in c["partial"] and "galileo" not in c["partial"]
    assert "CelesTrak" in c["attribution"] and "usage policy" in c["licence"]


def test_a_group_never_answered_is_partial_and_its_objects_absent():
    files = cat.build(fetched({"geo": [omm(1, "A")]}), generated=T0)
    assert set(files["catalogue"]["partial"]) == set(cat.CATALOGUE_GROUPS) - {"geo"}
    assert files["starlink"]["partial"] == ["starlink"] and files["starlink"]["records"]["count"] == 0


def test_a_record_sgp4_cannot_use_is_left_out():
    bad = omm(3, "BAD")
    del bad["MEAN_MOTION"]
    files = cat.build(fetched({"geo": [omm(1, "A"), bad, omm(4, "NAN", ECCENTRICITY=float("nan"))]}), generated=T0)
    assert files["catalogue"]["records"]["norad"] == [1]


@pytest.mark.parametrize("feed", ["catalogue", "starlink"])
def test_the_committed_samples_are_valid_feed_files(feed):
    # Starlink's sample is a test fixture only: its file is not published (cat.PUBLISHED).
    path = SAMPLES / "catalogue.json" if feed == "catalogue" else STARLINK_SAMPLE
    data = json.loads(path.read_text(encoding="utf-8"))
    validate(data, feed)
    rec = data["records"]
    assert rec["count"] > (1000 if feed == "catalogue" else 10000)
    for column in cat.COLUMNS:
        assert len(rec[column]) == rec["count"]


def test_the_command_writes_the_published_feed_and_the_fleet_cache_from_saved_answers(tmp_path):
    from eoatlas.feeds import cli

    saved = tmp_path / "saved"
    saved.mkdir()
    (saved / "geo.json").write_text(json.dumps([omm(1, "A")]))
    (saved / "starlink.json").write_text(json.dumps([omm(2, "STARLINK-2")]))
    cache = tmp_path / "orbits" / "gp_groups.json"
    assert cli.main(["celestrak", "--cache", str(cache), "--seed", str(saved)]) == 0
    assert cli.main(["catalogue", "--cache", str(cache), "--out", str(tmp_path / "feeds")]) == 0
    written = {p.stem: json.loads(p.read_text()) for p in (tmp_path / "feeds").glob("*.json")}
    assert written["catalogue"]["records"]["norad"] == [1]
    assert sorted(written) == ["catalogue"], "Starlink's file is not published"
    assert cli.main(["pack", "--cache", str(cache), "--packed", str(tmp_path / "state.gz")]) == 0
    restored = tmp_path / "restored.json"
    assert cli.main(["unpack", "--cache", str(restored), "--packed", str(tmp_path / "state.gz")]) == 0
    assert json.loads(restored.read_text()) == json.loads(cache.read_text())


def test_a_catalogue_missing_groups_says_so_in_a_warning(tmp_path, caplog):
    from eoatlas.feeds import cli

    saved = tmp_path / "saved"
    saved.mkdir()
    (saved / "geo.json").write_text(json.dumps([omm(1, "A")]))
    cache = tmp_path / "orbits" / "gp_groups.json"
    assert cli.main(["celestrak", "--cache", str(cache), "--seed", str(saved)]) == 0
    with caplog.at_level(logging.INFO, logger="eoatlas.feeds"):
        assert cli.main(["catalogue", "--cache", str(cache), "--out", str(tmp_path / "feeds")]) == 0
    missing = json.loads((tmp_path / "feeds" / "catalogue.json").read_text())["partial"]
    assert missing and "geo" not in missing
    (warning,) = [r.getMessage() for r in caplog.records
                  if r.levelno == logging.WARNING and r.getMessage().startswith("catalogue")]
    assert "partial" in warning and all(group in warning for group in missing)


def test_the_fleet_queries_are_asked_first_and_each_url_once():
    from eoatlas.feeds import cli
    from eoatlas.orbits.elements import GP_URLS

    urls = cli.all_urls()
    assert urls[: len(GP_URLS)] == GP_URLS
    assert len(urls) == len(set(urls)) == len(GP_URLS) + len(cat.CATALOGUE_GROUPS) - 3  # resource, weather, visual shared
    assert ck.group_url("starlink") not in urls


def test_a_record_the_page_would_refuse_is_left_out():
    bad = [{**omm(9, "X"), "ECCENTRICITY": 1.2}, {**omm(10, "Y"), "MEAN_MOTION": 0}, {**omm(0, "Z")},
           {**omm(11, "W"), "BSTAR": True}]
    assert not any(cat._usable(r) for r in bad)
    assert cat._usable(omm(12, "OK"))
