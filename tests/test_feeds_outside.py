"""The rules every feed job applies to outside data (fusion phase 4): answers capped in bytes before they are parsed,
text cut and cleaned, links kept only if https, coordinates and times checked, polygons rounded and simplified, and
each feed run alone so that a failure keeps its last good file."""

import json
import math
from datetime import UTC, datetime, timedelta

import httpx
import pytest

from eoatlas.feeds import outside as od
from eoatlas.feeds.envelope import envelope

NOW = datetime(2026, 11, 22, 12, tzinfo=UTC)


def client_answering(body: bytes, status: int = 200) -> httpx.Client:
    return httpx.Client(transport=httpx.MockTransport(lambda request: httpx.Response(status, content=body)))


class TestFetchCapped:
    def test_extra_headers_go_with_the_request_beside_the_clients(self):
        seen: dict[str, str] = {}

        def answer(request: httpx.Request) -> httpx.Response:
            seen.update(range=request.headers.get("range", ""), agent=request.headers.get("user-agent", ""))
            return httpx.Response(206, content=b"0123")

        with od.make_client(transport=httpx.MockTransport(answer)) as client:
            assert od.fetch_capped(client, "https://x/f", max_bytes=10, headers={"Range": "bytes=0-3"}) == b"0123"
        assert seen == {"range": "bytes=0-3", "agent": od.USER_AGENT}

    def test_returns_the_answer_within_its_cap(self):
        assert od.fetch_capped(client_answering(b"[1,2,3]"), "https://example.org/x", max_bytes=100) == b"[1,2,3]"

    def test_refuses_an_answer_past_its_cap_before_it_is_parsed(self):
        with pytest.raises(od.TooLarge):
            od.fetch_capped(client_answering(b"x" * 101), "https://example.org/x", max_bytes=100)

    def test_a_refusal_such_as_too_many_requests_is_an_error(self):
        with pytest.raises(httpx.HTTPStatusError):
            od.fetch_capped(client_answering(b"slow down", 429), "https://example.org/x", max_bytes=100)

    def test_sends_the_generic_user_agent_and_nothing_personal(self):
        seen = {}

        def answer(request: httpx.Request) -> httpx.Response:
            seen.update(request.headers)
            return httpx.Response(200, content=b"{}")

        with od.make_client(transport=httpx.MockTransport(answer)) as client:
            od.fetch_capped(client, "https://example.org/x", max_bytes=10)
        assert seen["user-agent"] == od.USER_AGENT
        assert "@" not in seen["user-agent"]


class TestText:
    def test_collapses_whitespace_and_drops_control_characters(self):
        assert od.text("  Falcon 9\u0000 Block\n\t5 ") == "Falcon 9 Block 5"

    def test_cuts_to_the_limit(self):
        assert od.text("a" * 600) == "a" * od.MAX_TEXT
        assert od.text("abcdef", 3) == "abc"

    def test_drops_invisible_and_direction_changing_characters(self):
        assert od.text("Fal\u202econ\u200b 9\u0085") == "Fal con 9"

    def test_anything_but_words_is_nothing(self):
        assert od.text("   ") is None
        assert od.text(42) is None
        assert od.text(None) is None


class TestHttpsLink:
    def test_keeps_an_https_link(self):
        assert od.https_link("https://www.youtube.com/watch?v=abc") == "https://www.youtube.com/watch?v=abc"

    @pytest.mark.parametrize("bad", [
        "http://example.org/", "javascript:alert(1)", "data:text/html,x", "https://user:pw@example.org/",
        "https:///nohost", "//example.org/", "https://example.org/" + "a" * 600, None, 3,
    ])
    def test_drops_anything_else(self, bad):
        assert od.https_link(bad) is None


class TestPlace:
    def test_keeps_a_place_on_earth(self):
        assert od.lat_lon(34.632, -120.611) == (34.632, -120.611)
        assert od.lat_lon("34.6", "-120.6") == (34.6, -120.6)

    @pytest.mark.parametrize("lat,lon", [(91, 0), (0, 181), (math.nan, 0), (0, math.inf), (None, 0), ("x", 0), (True, 0)])
    def test_drops_anything_off_it(self, lat, lon):
        assert od.lat_lon(lat, lon) is None


class TestInstants:
    def test_reads_an_iso_time_with_its_zone(self):
        assert od.iso_instant("2026-11-22T12:23:56Z", now=NOW) == datetime(2026, 11, 22, 12, 23, 56, tzinfo=UTC)
        assert od.iso_instant("2026-11-22T13:23:56+01:00", now=NOW) == datetime(2026, 11, 22, 12, 23, 56, tzinfo=UTC)

    def test_a_time_without_its_zone_is_not_guessed(self):
        assert od.iso_instant("2026-11-22T12:23:56", now=NOW) is None

    def test_a_time_more_than_a_year_from_the_run_is_dropped(self):
        assert od.iso_instant("2028-01-01T00:00:00Z", now=NOW) is None
        assert od.iso_instant("2025-01-01T00:00:00Z", now=NOW) is None

    def test_reads_epoch_milliseconds(self):
        ms = int(datetime(2026, 11, 20, tzinfo=UTC).timestamp() * 1000)
        assert od.epoch_ms_instant(ms, now=NOW) == datetime(2026, 11, 20, tzinfo=UTC)
        assert od.epoch_ms_instant("1795324704000", now=NOW) is None
        assert od.epoch_ms_instant(True, now=NOW) is None
        assert od.epoch_ms_instant(1e300, now=NOW) is None
        assert od.epoch_ms_instant(-1e300, now=NOW) is None


class TestIds:
    def test_keeps_an_id_a_link_can_carry(self):
        assert od.safe_id("951a341f-236b-42fe-a667-4ab2fcf36eac") == "951a341f-236b-42fe-a667-4ab2fcf36eac"
        assert od.safe_id("2026-NMGNF-000123") == "2026-NMGNF-000123"

    @pytest.mark.parametrize("bad", ["", "a b", "<script>", "a" * 65, "é", None, 7])
    def test_anything_else_is_not_an_id(self, bad):
        assert od.safe_id(bad) is None


class TestShapes:
    def test_rounds_to_three_decimals_and_drops_repeated_vertices(self):
        ring = [[-120.00011, 34.00012], [-120.00014, 34.00009], [-120.5, 34.5], [-120.00011, 34.00012]]
        assert od.rounded(ring) == [[-120.0, 34.0], [-120.5, 34.5], [-120.0, 34.0]]

    def test_simplifies_a_ring_until_it_fits_and_keeps_it_closed(self):
        n = 5_000
        ring = [[math.cos(2 * math.pi * i / n), math.sin(2 * math.pi * i / n)] for i in range(n)] + [[1.0, 0.0]]
        small = od.simplified(ring, 400)
        assert small is not None
        assert 4 <= len(small) <= 400
        assert small[0] == small[-1]

    def test_a_shape_already_small_enough_is_kept_as_it_is(self):
        ring = [[0.0, 0.0], [1.0, 0.0], [1.0, 1.0], [0.0, 0.0]]
        assert od.simplified(ring, 400) == ring

    def test_a_line_keeps_its_ends(self):
        line = [[i / 1000, math.sin(i / 50)] for i in range(3_000)]
        small = od.simplified(line, 100)
        assert small is not None and len(small) <= 100
        assert small[0] == line[0] and small[-1] == line[-1]

    def test_polygons_are_simplified_together_to_their_cap(self):
        n = 3_000
        ring = [[math.cos(2 * math.pi * i / n), math.sin(2 * math.pi * i / n)] for i in range(n)] + [[1.0, 0.0]]
        hole = [[0.1 * x, 0.1 * y] for x, y in ring]
        out = od.simplified_polygons([[ring, hole], [ring]], 500)
        assert out is not None and sum(len(r) for rings in out for r in rings) <= 500
        assert all(r[0] == r[-1] for rings in out for r in rings)

    def test_polygons_already_small_enough_are_kept(self):
        square = [[0.0, 0.0], [1.0, 0.0], [1.0, 1.0], [0.0, 0.0]]
        assert od.simplified_polygons([[square]], 100) == [[square]]

    def test_polygons_off_the_earth_are_refused(self):
        assert od.simplified_polygons([[[[0.0, 0.0], [181.0, 0.0], [1.0, 1.0], [0.0, 0.0]]]], 100) is None

    def test_a_shape_with_bad_coordinates_is_refused(self):
        assert od.simplified([[0.0, 0.0], [200.0, 0.0], [0.0, 1.0], [0.0, 0.0]], 400) is None


def a_feed(feed: str = "launches") -> dict:
    return envelope(feed, version=1, true_at=NOW, source="Test", licence="Test terms", attribution="Test",
                    records=[{"a": 1}], generated=NOW)


class TestPageRules:
    def test_an_id_with_a_trailing_newline_is_refused(self):
        assert od.safe_id("2026-NMGNF-000123\n") is None and od.safe_id("2026-NMGNF-000123") == "2026-NMGNF-000123"

    def test_an_open_ring_comes_back_closed(self):
        [[ring]] = od.simplified_polygons([[[[0.0, 0.0], [1.0, 0.0], [1.0, 1.0], [0.0, 1.0]]]], 100)
        assert ring[0] == ring[-1] and len(ring) == 5

    def test_an_answer_still_arriving_past_its_deadline_is_refused(self):
        with client_answering(b"x" * 10) as client, pytest.raises(od.TooSlow):
            od.fetch_capped(client, "https://example.org/f", max_bytes=100, deadline_s=-1)


class TestCheckIds:
    def test_a_repeated_id_in_a_list_or_in_columns_refuses_the_file(self):
        with pytest.raises(ValueError):
            od.check_ids([{"id": "a"}, {"id": "a"}])
        with pytest.raises(ValueError):
            od.check_ids({"id": ["f1", "f1"], "lat": [0, 0]})
        od.check_ids([{"id": "a"}, {"id": "b"}])
        od.check_ids({"id": ["f1", "f2"]})


class TestRunFeed:
    def test_writes_the_feed_it_built(self, tmp_path):
        assert od.run_feed("launches", a_feed, tmp_path) is True
        written = json.loads((tmp_path / "launches.json").read_text())
        assert written["records"] == [{"a": 1}]

    def test_a_failure_keeps_the_last_good_file_untouched(self, tmp_path, caplog):
        od.run_feed("launches", a_feed, tmp_path)
        before = (tmp_path / "launches.json").read_bytes()

        def broken() -> dict:
            raise httpx.HTTPStatusError("429", request=httpx.Request("GET", "https://x"), response=httpx.Response(429))

        assert od.run_feed("launches", broken, tmp_path) is False
        assert (tmp_path / "launches.json").read_bytes() == before
        assert "keeping the last file" in caplog.text

    def test_a_file_for_another_feed_is_refused_and_nothing_written(self, tmp_path):
        assert od.run_feed("launches", lambda: a_feed("fires"), tmp_path) is False
        assert not (tmp_path / "launches.json").exists()

    def test_the_run_time_is_the_feeds_own(self):
        assert od.within_a_year(NOW + timedelta(days=300), NOW)
        assert not od.within_a_year(NOW + timedelta(days=400), NOW)
