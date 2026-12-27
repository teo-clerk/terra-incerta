"""``python -m eoatlas.feeds.refresh``: every feed in one run, on past any failure, with a summary and an exit code
that says whether everything was refreshed. The steps are faked here; nothing is asked of any source."""

import logging
from datetime import UTC, datetime
from pathlib import Path

import pytest

from eoatlas.feeds import celestrak as ck
from eoatlas.feeds import cli, refresh

NOON = datetime(2026, 11, 23, 12, 0, tzinfo=UTC)
DAWN = datetime(2026, 11, 23, 5, 0, tzinfo=UTC)


def step(name, result=("ok", ""), calls=None):
    def go():
        if calls is not None:
            calls.append(name)
        if isinstance(result, BaseException):
            raise result
        return result
    return refresh.Step(name, go)


def ticking(seconds=2.0):
    ticks = iter(range(1000))
    return lambda: next(ticks) * seconds


def fetched(answered=(), failed=()):
    return ck.Fetched(records={}, times={}, failed=tuple(failed), error=RuntimeError("403") if failed else None,
                      answered=tuple(answered))


@pytest.fixture
def asked(monkeypatch):
    """The feeds and elements commands, recorded instead of run; each answers 0 unless told otherwise."""
    calls: list[list[str]] = []
    codes: dict[str, int] = {}

    def feeds_main(argv):
        calls.append(argv)
        return codes.get(argv[0], 0)

    def elements_main(argv):
        calls.append(["elements", *argv])
        return 0

    monkeypatch.setattr(refresh.cli, "main", feeds_main)
    monkeypatch.setattr(refresh.elements, "main", elements_main)
    monkeypatch.setattr(refresh.cli, "ask_celestrak", lambda cache: fetched(answered=("u1",)))
    return calls, codes


def by_name(steps):
    return {s.name: s for s in steps}


def test_every_step_runs_past_a_failure_and_each_says_how_it_went():
    calls: list[str] = []
    outcomes = refresh.run([step("a", calls=calls), step("b", RuntimeError("CelesTrak said 403"), calls),
                            step("c", ("failed", "kept the last file"), calls), step("d", calls=calls)])
    assert calls == ["a", "b", "c", "d"]
    assert [o.state for o in outcomes] == ["ok", "failed", "failed", "ok"]
    assert "RuntimeError" in outcomes[1].note and "403" in outcomes[1].note
    assert outcomes[2].note == "kept the last file"


def test_a_step_that_exits_is_a_failure_not_the_end_of_the_run():
    calls: list[str] = []
    outcomes = refresh.run([step("a", SystemExit(2), calls), step("b", calls=calls)])
    assert calls == ["a", "b"]
    assert outcomes[0].state == "failed" and "exit code 2" in outcomes[0].note


def test_ctrl_c_still_stops_the_run_after_the_rows_of_the_steps_done(caplog):
    calls: list[str] = []
    with caplog.at_level(logging.INFO, logger="eoatlas.feeds"), pytest.raises(KeyboardInterrupt):
        refresh.run([step("a", calls=calls), step("b", KeyboardInterrupt(), calls), step("c", calls=calls)])
    assert calls == ["a", "b"]
    assert "stopped by Ctrl-C during b" in caplog.text
    assert "refresh: 1 steps" in caplog.text and any(r.getMessage().startswith("a ") for r in caplog.records)


def test_a_skipped_step_is_not_run_and_says_why():
    calls: list[str] = []
    outcomes = refresh.run([step("a", calls=calls), step("air", calls=calls)], skip={"air"})
    assert calls == ["a"]
    assert (outcomes[1].state, outcomes[1].note) == ("skipped", "skipped on request")


def test_the_exit_code_is_zero_only_when_nothing_failed():
    def outcomes(*states):
        return [refresh.Outcome(f"s{i}", s, "", 0.0) for i, s in enumerate(states)]
    assert refresh.exit_code(outcomes("ok", "skipped", "ok")) == 0
    assert refresh.exit_code(outcomes("ok", "partial")) == 1
    assert refresh.exit_code(outcomes("failed", "ok")) == 1
    assert refresh.exit_code([]) == 0


def test_the_summary_names_every_step_with_its_state_time_and_note():
    outcomes = refresh.run([step("celestrak"), step("wind", ("failed", "kept the last file")), step("air")],
                           skip={"air"}, clock=ticking(2.0))
    lines = refresh.summary(outcomes)
    assert lines[0] == "refresh: 3 steps in 4 s: 1 ok, 1 failed, 1 skipped"
    assert [line.split()[0] for line in lines[1:]] == ["celestrak", "wind", "air"]
    assert "failed" in lines[2] and "2.0 s" in lines[2] and "kept the last file" in lines[2]
    assert "skipped on request" in lines[3]


def test_the_steps_are_in_order_and_each_feed_is_written_into_the_chosen_folders(asked, tmp_path):
    calls, _ = asked
    out, elements_out, cache = tmp_path / "feeds", tmp_path / "elements.json", tmp_path / "gp_groups.json"
    steps = refresh.default_steps(out=out, elements_out=elements_out, cache=cache, now=lambda: DAWN)
    assert tuple(s.name for s in steps) == refresh.STEPS
    outcomes = refresh.run(steps)
    assert {o.state for o in outcomes} == {"ok"}
    assert ["catalogue", "--cache", str(cache), "--out", str(out)] in calls
    assert ["elements", "publish", "--cache", str(tmp_path / "gp_cache.json"), "--out", str(elements_out)] in calls
    for feed in ("launches", "perimeters", "fires", "nhc", "wind", "air", "cameras", "floods", "gdacs"):
        assert [feed, "--out", str(out)] in calls


def test_a_feed_that_was_not_refreshed_fails_and_keeps_its_last_file(asked, tmp_path):
    _, codes = asked
    codes["wind"] = 1
    wind = by_name(refresh.default_steps(out=tmp_path, elements_out=tmp_path / "e.json", cache=tmp_path / "c.json",
                                         now=lambda: NOON))["wind"]
    (outcome,) = refresh.run([wind])
    assert outcome.state == "failed" and "last file is kept" in outcome.note


def test_gdacs_is_skipped_outside_its_visiting_hours_and_asked_inside_them(asked, tmp_path):
    calls, _ = asked

    def gdacs(at):
        return by_name(refresh.default_steps(out=tmp_path, elements_out=tmp_path / "e.json", cache=tmp_path / "c.json",
                                             now=lambda: at))["gdacs"]
    (outside,) = refresh.run([gdacs(NOON)])
    assert outside.state == "skipped" and "04:00" in outside.note and "12:00 UTC" in outside.note
    assert calls == []
    (inside,) = refresh.run([gdacs(DAWN)])
    assert inside.state == "ok" and calls == [["gdacs", "--out", str(tmp_path)]]


def test_celestrak_says_how_many_urls_answered_and_a_failure_makes_it_partial(asked, monkeypatch, tmp_path):
    def celestrak_step():
        return by_name(refresh.default_steps(out=tmp_path, elements_out=tmp_path / "e.json", cache=tmp_path / "c.json",
                                             now=lambda: NOON))["celestrak"]
    monkeypatch.setattr(refresh.cli, "ask_celestrak", lambda cache: fetched(answered=("u1", "u2"), failed=("u3",)))
    (partial,) = refresh.run([celestrak_step()])
    assert partial.state == "partial" and "2 answered, then one refused (RuntimeError: 403)" in partial.note
    assert "not asked" in partial.note
    monkeypatch.setattr(refresh.cli, "ask_celestrak", lambda cache: fetched(failed=("u1",)))
    (refused,) = refresh.run([celestrak_step()])
    assert refused.state == "failed" and refused.note.startswith("0 answered, then one refused")
    monkeypatch.setattr(refresh.cli, "ask_celestrak", lambda cache: fetched())
    (rested,) = refresh.run([celestrak_step()])
    assert rested.state == "ok" and "under 2 h ago" in rested.note


def test_the_hour_for_gdacs_is_read_when_its_turn_comes_not_when_the_run_starts(asked, tmp_path):
    calls, _ = asked

    def now():
        calls.append(["now"])
        return DAWN
    refresh.run(refresh.default_steps(out=tmp_path, elements_out=tmp_path / "e.json", cache=tmp_path / "c.json",
                                      now=now))
    assert calls.index(["now"]) == calls.index(["gdacs", "--out", str(tmp_path)]) - 1
    assert calls.index(["now"]) > calls.index(["cameras", "--out", str(tmp_path)])


def test_main_skips_what_it_is_told_and_exits_non_zero_when_a_feed_failed(monkeypatch, tmp_path, caplog):
    calls: list[str] = []
    made = {}

    def fake_steps(**kwargs):
        made.update(kwargs)
        return [step("celestrak", calls=calls), step("wind", ("failed", "kept"), calls), step("air", calls=calls),
                step("gdacs", calls=calls)]
    monkeypatch.setattr(refresh, "default_steps", fake_steps)
    with caplog.at_level(logging.INFO, logger="eoatlas.feeds"):
        assert refresh.main(["--skip", "air,gdacs", "--out", str(tmp_path)]) == 1
    assert calls == ["celestrak", "wind"]
    assert made["out"] == tmp_path
    assert "refresh: 4 steps" in caplog.text and "2 skipped" in caplog.text


def test_main_refuses_a_step_it_does_not_know():
    with pytest.raises(SystemExit) as stopped:
        refresh.main(["--skip", "air,planes"])
    assert stopped.value.code == 2


def test_the_feeds_command_asks_celestrak_and_writes_the_fleet_cache_beside_the_shared_one(monkeypatch, tmp_path):
    cache = tmp_path / "gp_groups.json"
    written: list[Path] = []
    monkeypatch.setattr(cli.celestrak, "fetch_urls", lambda c, urls: fetched(answered=urls[:2]))
    monkeypatch.setattr(cli.celestrak, "load", lambda c, urls: [])
    monkeypatch.setattr(cli, "write_fleet_cache", lambda path, records: written.append(path))
    got = cli.ask_celestrak(cache)
    assert len(got.answered) == 2
    assert written == [tmp_path / "gp_cache.json"]
