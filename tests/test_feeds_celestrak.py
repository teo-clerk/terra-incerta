"""One CelesTrak fetcher for every file made from GP data: each URL at most once per two-hour update, answers cached
one by one, the run stopped at the first failure with the last good answers kept (50 errors in two hours gets the
address firewalled)."""

import gzip
import json
import os
from datetime import UTC, datetime, timedelta

import pytest

from eoatlas.feeds import celestrak as ck

NOW = datetime(2026, 11, 22, 8, tzinfo=UTC)
URLS = (ck.group_url("stations"), ck.group_url("geo"), ck.group_url("galileo"))


class Client:
    """Answers each URL with its own records; ``fail`` makes a URL answer 403 (or raise)."""

    def __init__(self, fail=(), raises=False):
        self.asked, self.fail, self.raises = [], set(fail), raises

    def get(self, url):
        self.asked.append(url)
        if url in self.fail and self.raises:
            raise OSError("network down")
        status = 403 if url in self.fail else 200
        group = url.split("?")[1].split("=")[1].split("&")[0]

        class R:
            status_code = status

            def raise_for_status(self):
                if status >= 400:
                    raise ck.httpx.HTTPStatusError("403", request=None, response=None)

            def json(self):
                return [{"NORAD_CAT_ID": 1, "OBJECT_NAME": group.upper(), "EPOCH": "2026-11-22T01:00:00"}]

        return R()


def test_each_url_is_asked_once_per_update_and_answers_are_kept(tmp_path):
    cache = tmp_path / "gp_groups.json"
    client = Client()
    got = ck.fetch_urls(cache, URLS, now=NOW, client=client)
    assert client.asked == list(URLS)
    assert set(got.records) == set(URLS) and got.failed == ()
    again = ck.fetch_urls(cache, URLS, now=NOW + timedelta(minutes=90), client=client)
    assert client.asked == list(URLS), "nothing is asked inside two hours"
    assert again.records == got.records
    ck.fetch_urls(cache, URLS, now=NOW + timedelta(hours=2, minutes=1), client=client)
    assert len(client.asked) == 2 * len(URLS)


def test_the_run_stops_at_the_first_failure_and_keeps_the_last_good_answers(tmp_path):
    cache = tmp_path / "gp_groups.json"
    ck.fetch_urls(cache, URLS, now=NOW, client=Client())
    later = NOW + timedelta(hours=3)
    client = Client(fail={URLS[1]})
    got = ck.fetch_urls(cache, URLS, now=later, client=client)
    assert client.asked == list(URLS[:2]), "no request after a 403"
    assert got.failed == (URLS[1],)
    assert got.times[URLS[0]] == later
    assert got.times[URLS[1]] == NOW and got.times[URLS[2]] == NOW
    assert got.records[URLS[1]][0]["OBJECT_NAME"] == "GEO"


def test_a_network_error_is_a_failure_like_a_refusal(tmp_path):
    got = ck.fetch_urls(tmp_path / "c.json", URLS, now=NOW, client=Client(fail={URLS[0]}, raises=True))
    assert got.failed == (URLS[0],) and got.records == {}
    assert isinstance(got.error, OSError)


def test_an_empty_or_odd_answer_is_a_failure(tmp_path):
    class Empty(Client):
        def get(self, url):
            r = super().get(url)
            r.json = lambda: {"error": "no"}
            return r

    got = ck.fetch_urls(tmp_path / "c.json", URLS, now=NOW, client=Empty())
    assert got.failed == (URLS[0],)


def test_saved_answers_can_seed_the_cache_at_their_own_times(tmp_path):
    saved = tmp_path / "saved"
    saved.mkdir()
    (saved / "geo.json").write_text(json.dumps([{"NORAD_CAT_ID": 7, "EPOCH": "2026-11-22T01:00:00"}]))
    stamp = datetime(2026, 11, 22, 7, 50, tzinfo=UTC).timestamp()
    os.utime(saved / "geo.json", (stamp, stamp))
    cache = tmp_path / "gp_groups.json"
    ck.seed(cache, saved)
    client = Client()
    got = ck.fetch_urls(cache, (ck.group_url("geo"),), now=datetime(2026, 11, 22, 9, tzinfo=UTC), client=client)
    assert client.asked == [] and got.records[ck.group_url("geo")][0]["NORAD_CAT_ID"] == 7


def test_loading_asks_nothing_and_counts_a_url_behind_the_others_as_failed(tmp_path):
    cache = tmp_path / "gp_groups.json"
    ck.fetch_urls(cache, URLS[:1], now=NOW, client=Client())
    ck.fetch_urls(cache, URLS[1:], now=NOW + timedelta(hours=3), client=Client())
    got = ck.load(cache, URLS)
    assert got.failed == (URLS[0],)
    assert set(got.records) == set(URLS)
    assert ck.load(tmp_path / "none.json", URLS).records == {}


def test_the_fleet_cache_is_written_from_the_same_answers(tmp_path):
    from eoatlas.orbits import elements as el

    cache = tmp_path / "gp_groups.json"

    class Fleet(Client):
        def get(self, url):
            r = super().get(url)
            r.json = lambda: [{"NORAD_CAT_ID": 62261, "EPOCH": "2026-11-22T01:00:00"}, {"NORAD_CAT_ID": 99999, "EPOCH": "x"}]
            return r

    got = ck.fetch_urls(cache, el.GP_URLS, now=NOW, client=Fleet())
    records = el.write_fleet_cache(tmp_path / "gp_cache.json", got)
    assert [r["NORAD_CAT_ID"] for r in records] == [62261]
    written = json.loads((tmp_path / "gp_cache.json").read_text())
    assert written["fetched"] == NOW.isoformat(timespec="seconds")


def test_terra_is_taken_from_the_visual_group(tmp_path):
    """CelesTrak dropped Terra from "resource" in late 2026; without "visual" the page would draw it nowhere."""
    from eoatlas.orbits import elements as el

    visual = [{"NORAD_CAT_ID": 25994, "EPOCH": "2026-12-24T02:12:50"}]
    got = ck.Fetched(records={u: visual if "GROUP=visual" in u else [] for u in el.GP_URLS},
                     times=dict.fromkeys(el.GP_URLS, NOW), failed=(), error=None)
    assert [r["NORAD_CAT_ID"] for r in el.write_fleet_cache(tmp_path / "gp_cache.json", got)] == [25994]


def test_unpacking_nothing_or_an_empty_file_leaves_the_cache_alone_and_a_damaged_one_stops(tmp_path):
    cache = tmp_path / "orbits" / "gp_groups.json"
    ck.unpack(tmp_path / "missing.gz", cache)
    (tmp_path / "empty.gz").write_bytes(b"")
    ck.unpack(tmp_path / "empty.gz", cache)
    assert not cache.exists()
    (tmp_path / "bad.gz").write_bytes(b"not gzip")
    with pytest.raises(OSError):
        ck.unpack(tmp_path / "bad.gz", cache)


def test_a_packed_cache_that_inflates_past_its_cap_stops_the_run(tmp_path, monkeypatch):
    monkeypatch.setattr(ck, "MAX_CACHE_BYTES", 1_000)
    (tmp_path / "bomb.gz").write_bytes(gzip.compress(b"0" * 100_000))
    with pytest.raises(OSError, match="inflates past"):
        ck.unpack(tmp_path / "bomb.gz", tmp_path / "gp_groups.json")
    assert not (tmp_path / "gp_groups.json").exists()
