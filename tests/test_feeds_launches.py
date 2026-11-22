"""The launches feed (fusion phase 4, stage 1): Launch Library 2's next launches and last few, two calls a run, reduced
to what a card says, with every link https, every text cut, every place checked and no image republished."""

import json
from datetime import UTC, datetime
from pathlib import Path

import httpx
import pytest

from eoatlas.feeds import launches as ll
from eoatlas.feeds.envelope import validate

NOW = datetime(2026, 11, 22, 12, tzinfo=UTC)
SAMPLE = Path("web/public/data/feeds/launches.json")


def launch(**over) -> dict:
    base = {
        "id": "951a341f-236b-42fe-a667-4ab2fcf36eac",
        "name": "Falcon 9 Block 5 | NROL-136",
        "net": "2026-11-22T12:23:56Z",
        "net_precision": {"abbrev": "SEC", "name": "Second"},
        "window_start": "2026-11-22T12:16:00Z",
        "window_end": "2026-11-22T12:46:00Z",
        "status": {"abbrev": "Go", "name": "Go for Launch"},
        "probability": 90,
        "launch_service_provider": {"name": "SpaceX"},
        "rocket": {"configuration": {"name": "Falcon 9"}},
        "mission": {"name": "NROL-136", "type": "Government/Top Secret", "description": "Fifteenth batch.",
                    "orbit": {"name": "Low Earth Orbit", "abbrev": "LEO"},
                    "vid_urls": [{"priority": 8, "url": "https://www.youtube.com/watch?v=b"},
                                 {"priority": 2, "url": "https://www.youtube.com/watch?v=a"}],
                    "info_urls": [{"priority": 10, "url": "https://www.spacex.com/launches/nrol136"}]},
        "pad": {"name": "Space Launch Complex 4E", "latitude": "34.632", "longitude": "-120.611",
                "location": {"name": "Vandenberg SFB, CA, USA", "country": {"alpha_2_code": "US"}}},
        "image": {"image_url": "https://example.org/rocket.jpg", "license": {"name": "CC BY-NC 2.0"}},
    }
    return {**base, **over}


class TestNormalise:
    def test_keeps_what_a_card_says(self):
        [r] = ll.normalise({"results": [launch()]}, upcoming=True, now=NOW)
        assert r == {
            "id": "951a341f-236b-42fe-a667-4ab2fcf36eac", "name": "Falcon 9 Block 5 | NROL-136",
            "net": "2026-11-22T12:23:56Z", "precision": "SEC",
            "window": ["2026-11-22T12:16:00Z", "2026-11-22T12:46:00Z"],
            "status": "Go", "status_text": "Go for Launch", "probability": 90,
            "provider": "SpaceX", "rocket": "Falcon 9", "mission": "NROL-136", "mission_type": "Government/Top Secret",
            "mission_text": "Fifteenth batch.", "orbit": "Low Earth Orbit", "pad": "Space Launch Complex 4E",
            "site": "Vandenberg SFB, CA, USA", "country": "US", "lat": 34.632, "lon": -120.611,
            "webcast": "https://www.youtube.com/watch?v=a", "info": "https://www.spacex.com/launches/nrol136",
            "fail_reason": None, "upcoming": True,
        }

    def test_republishes_no_image(self):
        [r] = ll.normalise({"results": [launch()]}, upcoming=True, now=NOW)
        assert "image" not in json.dumps(r)

    def test_links_that_are_not_https_are_dropped(self):
        bad = launch(mission={**launch()["mission"], "vid_urls": [{"priority": 1, "url": "javascript:alert(1)"}],
                              "info_urls": [{"priority": 1, "url": "http://example.org/"}]})
        [r] = ll.normalise({"results": [bad]}, upcoming=True, now=NOW)
        assert r["webcast"] is None and r["info"] is None

    def test_links_at_the_top_level_are_read_too(self):
        # Detailed mode puts them beside the launch, normal mode inside its mission.
        top = launch(vid_urls=[{"priority": 1, "url": "https://example.org/live"}])
        top["mission"] = {**top["mission"], "vid_urls": []}
        [r] = ll.normalise({"results": [top]}, upcoming=True, now=NOW)
        assert r["webcast"] == "https://example.org/live"

    def test_a_launch_without_a_place_or_a_time_is_left_out(self):
        no_place = launch(pad={"name": "Somewhere", "latitude": None, "longitude": None, "location": {}})
        no_time = launch(id="b", net=None)
        assert ll.normalise({"results": [no_place, no_time]}, upcoming=True, now=NOW) == []

    def test_a_pad_without_coordinates_falls_back_to_its_location_s(self):
        # God's Eye View's rule: an absent coordinate is not zero, and the location's "lon,lat" is the fall-back.
        pad = {"name": "Pad", "latitude": "", "longitude": None, "location": {"name": "Site", "coordinates": "-80.6,28.5"}}
        [r] = ll.normalise({"results": [launch(pad=pad)]}, upcoming=True, now=NOW)
        assert (r["lat"], r["lon"]) == (28.5, -80.6)

    def test_an_unknown_status_or_precision_is_said_as_unknown(self):
        odd = launch(status={"abbrev": "<script>", "name": "x"}, net_precision={"abbrev": "nonsense!"})
        [r] = ll.normalise({"results": [odd]}, upcoming=True, now=NOW)
        assert r["status"] == "Unknown" and r["precision"] is None

    def test_texts_are_cut(self):
        long = launch(mission={**launch()["mission"], "description": "word " * 300})
        [r] = ll.normalise({"results": [long]}, upcoming=True, now=NOW)
        assert len(r["mission_text"]) <= 500

    def test_a_probability_outside_0_to_100_is_dropped(self):
        [r] = ll.normalise({"results": [launch(probability=140)]}, upcoming=True, now=NOW)
        assert r["probability"] is None

    def test_an_answer_that_is_not_a_list_of_launches_gives_nothing(self):
        assert ll.normalise({"detail": "Request was throttled."}, upcoming=True, now=NOW) == []
        assert ll.normalise([1, "x", None], upcoming=True, now=NOW) == []


class TestBuild:
    def test_joins_the_next_and_the_last_launches_in_time_order_once_each(self):
        upcoming = json.dumps({"results": [launch(), launch(id="c", net="2026-11-25T00:00:00Z")]}).encode()
        previous = json.dumps({"results": [launch(id="p", net="2026-11-20T00:00:00Z", status={"abbrev": "Success", "name": "Launch Successful"}),
                                           launch()]}).encode()
        feed = ll.build(upcoming, previous, now=NOW)
        validate(feed, "launches")
        assert [r["id"] for r in feed["records"]] == ["p", "951a341f-236b-42fe-a667-4ab2fcf36eac", "c"]
        assert feed["records"][1]["upcoming"] is True
        assert feed["partial"] == []
        assert feed["attribution"] == "Launch data: The Space Devs, Launch Library 2"

    def test_without_the_last_launches_the_feed_is_partial(self):
        feed = ll.build(json.dumps({"results": [launch()]}).encode(), None, now=NOW)
        assert feed["partial"] == ["previous launches"]

    def test_an_answer_for_the_last_launches_that_is_not_json_makes_the_feed_partial(self):
        feed = ll.build(json.dumps({"results": [launch()]}).encode(), b"<html>Bad gateway</html>", now=NOW)
        assert feed["partial"] == ["previous launches"] and len(feed["records"]) == 1

    def test_an_id_a_link_cannot_carry_is_left_out(self):
        assert ll.normalise({"results": [launch(id="has spaces")]}, upcoming=True, now=NOW) == []

    def test_without_any_next_launch_nothing_is_published(self):
        with pytest.raises(ValueError):
            ll.build(json.dumps({"results": []}).encode(), None, now=NOW)

    def test_fetches_two_pages_with_the_generic_user_agent(self):
        asked = []

        def answer(request: httpx.Request) -> httpx.Response:
            asked.append((request.url.path, dict(request.url.params), request.headers["user-agent"]))
            return httpx.Response(200, json={"results": [launch()]})

        with httpx.Client(transport=httpx.MockTransport(answer), headers={"User-Agent": ll.USER_AGENT}) as client:
            upcoming, previous = ll.fetch(client)
        assert upcoming and previous
        assert [a[0] for a in asked] == ["/2.3.0/launches/upcoming/", "/2.3.0/launches/previous/"]
        assert asked[0][1] == {"limit": "30", "mode": "normal"} and asked[1][1] == {"limit": "10", "mode": "normal"}

    def test_a_refusal_of_the_last_launches_keeps_the_next_ones(self):
        def answer(request: httpx.Request) -> httpx.Response:
            if "previous" in request.url.path:
                return httpx.Response(429, json={"detail": "throttled"})
            return httpx.Response(200, json={"results": [launch()]})

        with httpx.Client(transport=httpx.MockTransport(answer)) as client:
            upcoming, previous = ll.fetch(client)
        assert upcoming and previous is None


def test_the_committed_sample_is_a_launches_feed():
    feed = json.loads(SAMPLE.read_text())
    validate(feed, "launches")
    assert 20 <= len(feed["records"]) <= ll.MAX_LAUNCHES
    assert all(r["webcast"] is None or r["webcast"].startswith("https://") for r in feed["records"])
    assert any(not r["upcoming"] for r in feed["records"])
