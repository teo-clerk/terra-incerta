"""The wind job (fusion phase 5, stage 2): NOAA GFS's 10 m wind, found through each step's inventory, fetched by
range, decoded by eoatlas.feeds.grib2, checked and written as wind.json.

The inventories are two real ones saved on 22 Nov 2026 (the 00Z analysis, the 06Z six-hour forecast); the messages
are the real fixtures beside them or small ones written by tests/grib2_encoder.py.
"""

from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta, timezone
from pathlib import Path

import httpx
import numpy as np
import pytest

from eoatlas.feeds import gfs, grib2
from eoatlas.feeds import outside as od
from eoatlas.feeds.cli import main
from eoatlas.feeds.envelope import validate
from grib2_encoder import encode

FIXTURES = Path(__file__).parent / "fixtures" / "gfs"
REFERENCE = json.loads((FIXTURES / "reference.json").read_text())["messages"]
C06 = datetime(2026, 11, 22, 6, tzinfo=UTC)
C00 = datetime(2026, 11, 22, 0, tzinfo=UTC)
SMALL = gfs.Grid(nx=4, ny=3, lo1=0.0, la1=90.0, dx=1.0, dy=1.0)


def inventory(name: str) -> bytes:
    return (FIXTURES / name).read_bytes()


def edited(raw: bytes, old: str, new: str) -> bytes:
    text = raw.decode()
    assert text.count(old) == 1, old
    return text.replace(old, new).encode()


class TestInventory:
    def test_the_two_wind_messages_of_a_forecast_step(self):
        ranges = gfs.wind_ranges(inventory("c06f006.idx"), C06, 6)
        assert ranges == {"u": (35431851, 35509751), "v": (35509752, 35587923)}
        first, last = ranges["v"]
        assert last - first + 1 == len((FIXTURES / "c06f006-vgrd.grib2").read_bytes())

    def test_the_analysis_says_anl_and_skips_the_10_mb_level(self):
        """The same file has UGRD at "10 mb" (high in the stratosphere): only "10 m above ground" is the wind here."""
        ranges = gfs.wind_ranges(inventory("c00f000.idx"), C00, 0)
        first, last = ranges["u"]
        assert first == 35098652
        assert last - first + 1 == len((FIXTURES / "c00f000-ugrd.grib2").read_bytes())

    @pytest.mark.parametrize("cycle, hour, message", [(C00, 6, "cycle"), (C06, 3, "step")])
    def test_another_cycle_or_step_than_asked(self, cycle, hour, message):
        with pytest.raises(ValueError, match=message):
            gfs.wind_ranges(inventory("c06f006.idx"), cycle, hour)

    @pytest.mark.parametrize("old, new, message", [
        (":VGRD:10 m above ground:", ":VGRD:10 m above sea:", "both"),
        (":ICEG:10 m above mean sea level:", ":UGRD:10 m above ground:", "twice"),
        ("589:35509752:", "589:35009752:", "order"),
        ("590:35587924:", "590:x:", "line"),
    ])
    def test_an_inventory_that_cannot_locate_the_wind(self, old, new, message):
        with pytest.raises(ValueError, match=message):
            gfs.wind_ranges(edited(inventory("c06f006.idx"), old, new), C06, 6)

    def test_a_range_larger_than_any_wind_message(self):
        """With the lines after VGRD gone up to one 600 kB on, its range would run past any 1° message."""
        lines = inventory("c06f006.idx").decode().splitlines()
        far = 35509752 + 600_000
        kept = [line for line in lines if int(line.split(":")[1]) <= 35509752 or int(line.split(":")[1]) > far]
        with pytest.raises(ValueError, match="larger"):
            gfs.wind_ranges("\n".join(kept).encode(), C06, 6)

    def test_a_wind_message_last_in_the_file_has_no_stated_end(self):
        lines = inventory("c06f006.idx").decode().splitlines()
        cut = "\n".join(line for line in lines if int(line.split(":")[0].split(".")[0]) <= 589).encode()
        with pytest.raises(ValueError, match="end"):
            gfs.wind_ranges(cut, C06, 6)

    def test_bytes_that_are_not_an_inventory(self):
        with pytest.raises(ValueError):
            gfs.wind_ranges(b"\xff\xfe<html>", C06, 6)


class TestCycle:
    def test_cycles_start_every_six_hours(self):
        assert gfs.cycle_of(datetime(2026, 11, 22, 11, 59, 59, tzinfo=UTC)) == C06
        assert gfs.cycle_of(datetime(2026, 11, 22, 12, 0, tzinfo=UTC)) == datetime(2026, 11, 22, 12, tzinfo=UTC)
        assert gfs.cycle_of(datetime(2026, 11, 22, 7, 30, tzinfo=timezone(timedelta(hours=2)))) == C00

    def test_a_time_without_its_zone_is_refused(self):
        with pytest.raises(ValueError, match="zone"):
            gfs.cycle_of(datetime(2026, 11, 22, 7, 30))

    def test_the_url_of_a_step(self):
        assert gfs.file_url(C06, 3) == "https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.20261122/06/atmos/gfs.t06z.pgrb2.1p00.f003"

    def _client(self, answer) -> httpx.Client:
        return od.make_client(transport=httpx.MockTransport(answer))

    def test_the_newest_cycle_whose_last_step_is_out(self):
        asked: list[str] = []

        def answer(request: httpx.Request) -> httpx.Response:
            asked.append(request.url.path)
            if "/gfs.20261122/12/" in request.url.path:
                return httpx.Response(404)
            return httpx.Response(200, content=b"inventory")

        with self._client(answer) as client:
            cycle, last = gfs.newest_cycle(client, datetime(2026, 11, 22, 15, 6, tzinfo=UTC))
        assert (cycle, last) == (C06, b"inventory")
        assert asked == ["/gfs.20261122/12/atmos/gfs.t12z.pgrb2.1p00.f018.idx", "/gfs.20261122/06/atmos/gfs.t06z.pgrb2.1p00.f018.idx"]

    def test_no_complete_cycle_in_a_day(self):
        with self._client(lambda request: httpx.Response(404)) as client, pytest.raises(ValueError, match="24 h"):
            gfs.newest_cycle(client, datetime(2026, 11, 22, 15, 6, tzinfo=UTC))

    @pytest.mark.parametrize("status", [503, 302])
    def test_a_server_error_or_redirect_is_not_a_missing_cycle(self, status):
        with self._client(lambda request: httpx.Response(status)) as client, pytest.raises(httpx.HTTPStatusError):
            gfs.newest_cycle(client, datetime(2026, 11, 22, 15, 6, tzinfo=UTC))

    def test_a_forbidden_key_is_a_missing_one(self):
        """S3 answers 403 rather than 404 for a missing key when listing is not allowed."""
        def answer(request: httpx.Request) -> httpx.Response:
            return httpx.Response(403 if "/12/" in request.url.path else 200, content=b"inventory")

        with self._client(answer) as client:
            assert gfs.newest_cycle(client, datetime(2026, 11, 22, 15, 6, tzinfo=UTC))[0] == C06


def small_inventory(cycle: datetime, hour: int, sizes: tuple[int, int]) -> bytes:
    """An inventory with the two wind messages between two others, each message ``sizes`` bytes long."""
    words = "anl" if hour == 0 else f"{hour} hour fcst"
    d = f"d={cycle:%Y%m%d%H}"
    return (f"1:0:{d}:PRMSL:mean sea level:{words}:\n2:100:{d}:UGRD:10 m above ground:{words}:\n"
            f"3:{100 + sizes[0]}:{d}:VGRD:10 m above ground:{words}:\n4:{100 + sum(sizes)}:{d}:TMP:2 m above ground:{words}:\n").encode()


class TestFetch:
    def _serve(self, *, ignore_range: bool = False, short: bool = False, whole: bool = False, shifted: bool = False,
               encodings: list[str | None] | None = None):
        asked: list[tuple[str, str | None]] = []
        body = bytes(range(256)) * 4

        def answer(request: httpx.Request) -> httpx.Response:
            path = request.url.path
            asked.append((path.rsplit("/", 1)[1], request.headers.get("range")))
            if encodings is not None:
                encodings.append(request.headers.get("accept-encoding"))
            if "/12/" in path:
                return httpx.Response(404)
            if path.endswith(".idx"):
                return httpx.Response(200, content=small_inventory(C06, int(path[-7:-4]), (40, 50)))
            if ignore_range:
                return httpx.Response(200, content=b"x" * (grib2.MAX_MESSAGE_BYTES + 1))
            first, last = (int(n) for n in request.headers["range"].removeprefix("bytes=").split("-"))
            if whole:  # the right length, but a whole-file answer
                return httpx.Response(200, content=body[first:last + 1])
            at = first + 1 if shifted else first
            sent = body[at:last + (0 if short else 1) + (1 if shifted else 0)]
            return httpx.Response(206, content=sent, headers={"Content-Range": f"bytes {at}-{at + len(sent) - 1}/{len(body)}"})

        return asked, answer

    def test_seven_inventories_and_fourteen_ranges(self):
        asked, answer = self._serve()
        with od.make_client(transport=httpx.MockTransport(answer)) as client:
            cycle, got = gfs.fetch(client, datetime(2026, 11, 22, 15, tzinfo=UTC))
        assert cycle == C06
        assert sorted(got) == sorted((h, c) for h in gfs.STEP_HOURS for c in ("u", "v"))
        assert got[(3, "u")] == (bytes(range(256)) * 4)[100:140]
        ranges = [r for name, r in asked if r]
        assert ranges.count("bytes=100-139") == 7 and ranges.count("bytes=140-189") == 7
        assert sum(name.endswith(".idx") for name, _ in asked) == 8  # 12Z's last step, then 06Z's seven

    def test_a_server_that_ignores_the_range_is_refused_before_its_body_is_read(self):
        _, answer = self._serve(ignore_range=True)
        with od.make_client(transport=httpx.MockTransport(answer)) as client, pytest.raises(od.NotTheRange, match="200"):
            gfs.fetch(client, datetime(2026, 11, 22, 15, tzinfo=UTC))

    def test_a_whole_file_answer_of_the_right_length_is_refused(self):
        """Only a 206 says the bytes are the range asked for; a 200 of the same length could be any bytes."""
        _, answer = self._serve(whole=True)
        with od.make_client(transport=httpx.MockTransport(answer)) as client, pytest.raises(od.NotTheRange, match="200"):
            gfs.fetch(client, datetime(2026, 11, 22, 15, tzinfo=UTC))

    def test_a_range_from_the_wrong_place_is_refused(self):
        _, answer = self._serve(shifted=True)
        with od.make_client(transport=httpx.MockTransport(answer)) as client, pytest.raises(od.NotTheRange, match="bytes 101-140"):
            gfs.fetch(client, datetime(2026, 11, 22, 15, tzinfo=UTC))

    def test_every_request_asks_for_the_bytes_as_stored(self):
        """No compression: a byte cap counts what arrives, and a range of a compressed answer is not the file's."""
        encodings: list[str | None] = []
        _, answer = self._serve(encodings=encodings)
        with od.make_client(transport=httpx.MockTransport(answer)) as client:
            gfs.fetch(client, datetime(2026, 11, 22, 15, tzinfo=UTC))
        assert encodings and set(encodings) == {"identity"}

    def test_one_budget_for_the_whole_run(self, monkeypatch):
        """Each request has its own deadline; the run as a whole has one too, so a source answering slowly on every
        request is cut off with a reason before the workflow's step limit kills it without one."""
        monkeypatch.setattr(gfs, "RUN_DEADLINE_S", -1.0)
        _, answer = self._serve()
        with od.make_client(transport=httpx.MockTransport(answer)) as client, pytest.raises(od.TooSlow, match="run"):
            gfs.fetch(client, datetime(2026, 11, 22, 15, tzinfo=UTC))

    def test_an_answer_shorter_than_its_range(self):
        _, answer = self._serve(short=True)
        with od.make_client(transport=httpx.MockTransport(answer)) as client, pytest.raises(ValueError, match="bytes"):
            gfs.fetch(client, datetime(2026, 11, 22, 15, tzinfo=UTC))


VALUES = {"u": [12, -30, 0, 7, 5, 5, 5, 5, -1, -2, -3, -4], "v": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]}
NOW = datetime(2026, 11, 22, 10, 30, tzinfo=UTC)


def small_messages(changes: dict[tuple[int, str], dict] | None = None) -> dict[tuple[int, str], bytes]:
    """Seven steps of u and v on SMALL, decimal scale 1 (the integers are decimetres a second)."""
    out = {}
    for hour in gfs.STEP_HOURS:
        for comp, parameter in (("u", 2), ("v", 3)):
            kwargs = {"ni": 4, "nj": 3, "decimal_scale": 1, "parameter": parameter, "hours": hour, "run": (2026, 11, 22, 6)}
            kwargs.update((changes or {}).get((hour, comp), {}))
            out[(hour, comp)] = encode([x + hour for x in VALUES[comp]], **kwargs)
    return out


class TestBuild:
    def test_seven_steps_in_decimetres_a_second(self):
        data = gfs.build(small_messages(), now=NOW, grid=SMALL)
        validate(data, "wind")
        records = data["records"]
        assert records["grid"] == {"nx": 4, "ny": 3, "lo1": 0.0, "la1": 90.0, "dx": 1.0, "dy": 1.0}
        assert records["issued"] == data["true_at"] == "2026-11-22T06:00:00Z"
        assert [s["valid"] for s in records["steps"]] == [f"2026-11-22T{h:02d}:00:00Z" for h in (6, 9, 12, 15, 18, 21)] + ["2026-11-23T00:00:00Z"]
        assert records["steps"][1]["u"] == [x + 3 for x in VALUES["u"]]
        assert records["steps"][4]["v"] == [x + 12 for x in VALUES["v"]]
        assert "modified NOAA GFS data" in data["attribution"]

    @pytest.mark.parametrize("key, change, message", [
        ((3, "u"), {"hours": 4}, "step"),
        ((3, "u"), {"parameter": 3}, "component"),
        ((6, "v"), {"run": (2026, 11, 22, 0)}, "cycle"),
        ((9, "v"), {"ni": 3, "nj": 4}, "grid"),
        ((0, "u"), {"la1": 89.0}, "grid"),
    ])
    def test_a_message_that_is_not_the_one_its_place_says(self, key, change, message):
        with pytest.raises(ValueError, match=message):
            gfs.build(small_messages({key: change}), now=NOW, grid=SMALL)

    def test_messages_of_another_cycle_than_fetched(self):
        with pytest.raises(ValueError, match="fetched"):
            gfs.build(small_messages(), now=NOW, grid=SMALL, cycle=C00)

    def test_a_missing_message(self):
        messages = small_messages()
        del messages[(12, "v")]
        with pytest.raises(ValueError, match="missing"):
            gfs.build(messages, now=NOW, grid=SMALL)

    @pytest.mark.parametrize("now", [C06 - timedelta(hours=1), C06 + timedelta(days=3)])
    def test_a_cycle_that_is_not_recent(self, now):
        with pytest.raises(ValueError, match="recent"):
            gfs.build(small_messages(), now=now, grid=SMALL)

    def test_a_file_over_its_cap(self, monkeypatch):
        monkeypatch.setattr(gfs, "MAX_FILE_BYTES", 500)
        with pytest.raises(ValueError, match="bytes"):
            gfs.build(small_messages(), now=NOW, grid=SMALL)

    def test_the_real_analysis_rounds_to_ecCodes_values(self):
        """Row 0 is 90° N and column 0 is 0° E, as web/src/wind/model.ts reads them; each value is ecCodes' to the
        nearest 0.1 m/s."""
        for name in ("c06f000-ugrd", "c06f000-vgrd"):
            field = grib2.decode((FIXTURES / f"{name}.grib2").read_bytes())
            gfs.check_field(field, name[8], 0, C06, gfs.GRID)
            dm = gfs.decimetres(field)
            assert len(dm) == 360 * 181
            for index, value in REFERENCE[name]["points"].items():
                assert dm[int(index)] == int(np.rint(value * 10)), (name, index)


def test_the_command_reads_saved_answers_and_keeps_the_last_file_on_failure(tmp_path, monkeypatch):
    monkeypatch.setattr(gfs, "GRID", SMALL)
    saved = tmp_path / "saved"
    saved.mkdir()
    for (hour, comp), body in small_messages().items():
        (saved / gfs.saved_name(hour, comp)).write_bytes(body)
    out = tmp_path / "out"
    assert main(["wind", "--saved", str(saved), "--at", NOW.isoformat(), "--out", str(out)]) == 0
    written = json.loads((out / "wind.json").read_text())
    assert written["records"]["issued"] == "2026-11-22T06:00:00Z"
    (saved / gfs.saved_name(9, "u")).write_bytes(b"GRIB broken")
    assert main(["wind", "--saved", str(saved), "--at", NOW.isoformat(), "--out", str(out)]) == 1
    assert json.loads((out / "wind.json").read_text()) == written


def test_the_committed_sample_is_a_wind_file():
    sample = json.loads(Path("web/public/data/feeds/wind.json").read_text())
    validate(sample, "wind")
    records = sample["records"]
    assert records["grid"] == {"nx": 360, "ny": 181, "lo1": 0.0, "la1": 90.0, "dx": 1.0, "dy": 1.0}
    assert len(records["steps"]) == len(gfs.STEP_HOURS)
    assert all(len(s["u"]) == len(s["v"]) == 360 * 181 for s in records["steps"])
    assert Path("web/public/data/feeds/wind.json").stat().st_size <= gfs.MAX_FILE_BYTES
