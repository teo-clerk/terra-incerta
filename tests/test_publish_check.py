"""The feeds workflow's publish check (.github/workflows/feeds.yml), run here against the committed samples: it is
all or nothing, so a check that refused a good file would stop every feed from being published."""

from __future__ import annotations

import gzip
import json
import shutil
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[1]


def _check_script(root: Path) -> str:
    steps = yaml.safe_load((ROOT / ".github/workflows/feeds.yml").read_text())["jobs"]["publish"]["steps"]
    run = next(s["run"] for s in steps if s.get("name") == "Check the files are what the page reads")
    body = run.split("<<'PY'\n", 1)[1].rsplit("PY", 1)[0]
    return body.replace('pathlib.Path("/tmp/feeds")', f"pathlib.Path({str(root)!r})")


def _artifact(tmp_path: Path) -> Path:
    """The fetch job's artifact, laid out as the publish job downloads it, from the committed files."""
    root = tmp_path / "feeds"
    (root / "data" / "feeds").mkdir(parents=True)
    (root / "state").mkdir()
    shutil.copy(ROOT / "web/public/data/elements.json", root / "elements.json")
    for f in (ROOT / "web/public/data/feeds").glob("*.json"):
        shutil.copy(f, root / "data" / "feeds" / f.name)
    (root / "state" / "gp_groups.json.gz").write_bytes(gzip.compress(b"{}"))
    return root


def test_the_committed_samples_pass_the_publish_check(tmp_path):
    root = _artifact(tmp_path)
    assert (root / "data" / "feeds" / "wind.json").is_file()
    exec(compile(_check_script(root), "publish-check", "exec"), {})


def test_the_check_refuses_a_wind_file_of_another_grid(tmp_path):
    root = _artifact(tmp_path)
    wind = root / "data" / "feeds" / "wind.json"
    wind.write_text(wind.read_text().replace('"nx":360', '"nx":361', 1))
    with pytest.raises(AssertionError, match="grid"):
        exec(compile(_check_script(root), "publish-check", "exec"), {})


@pytest.mark.parametrize(("field", "text"), [("source", "x" * 501), ("licence", "x" * 501), ("attribution", "x" * 501),
                                             ("attribution", "\U0001F30D" * 300), ("source", "")])
def test_the_check_refuses_a_credit_the_page_would_refuse(tmp_path, field, text):
    """The page (web/src/feeds/envelope.ts) refuses a file whose credit or terms are empty or over 500 characters:
    published, such a file would only be refused there, so it is refused here first."""
    root = _artifact(tmp_path)
    wind = root / "data" / "feeds" / "wind.json"
    doc = json.loads(wind.read_text())
    wind.write_text(json.dumps({**doc, field: text}))
    with pytest.raises(AssertionError, match="credit"):
        exec(compile(_check_script(root), "publish-check", "exec"), {})


def _edit_records(root: Path, name: str, change) -> None:
    path = root / "data" / "feeds" / name
    doc = json.loads(path.read_text())
    change(doc["records"])
    path.write_text(json.dumps(doc))


@pytest.mark.parametrize(("change", "words"), [
    (lambda r: r["cells"][0].__setitem__("lat", "52.1"), "not over Europe"),
    (lambda r: r["cells"][0].__setitem__("id", "e50:1,2;x"), "odd cell"),
    (lambda r: r["cells"].append(dict(r["cells"][0])), "repeated cell"),
    (lambda r: r["scan"].__setitem__("aircraft", r["scan"]["aircraft"] + 1), "disagree"),
    (lambda r: r["cells"][0]["ring"].__setitem__(0, [70.0, 50.0]), "not a hexagon"),
    (lambda r: r["cells"][0].__setitem__("ring", [r["cells"][0]["ring"][0]] * 6), "not a hexagon"),
    (lambda r: r["cells"][0].__setitem__("id", "e25:1,1"), "scan's size"),
    (lambda r: r["scan"].__setitem__("from", "2026-11-23T01:29:58.5Z"), "UTC second"),
    (lambda r: (r["cells"][0].__setitem__("aircraft", 0), r["cells"][0].__setitem__("degraded", 0)), "odd cell"),
    (lambda r: r["cells"][0].__setitem__("level", "high" if r["cells"][0]["level"] != "high" else "low"), "band is not its counts"),
    (lambda r: r["cells"][0].__setitem__("percent", r["cells"][0]["percent"] + 5), "band is not its counts"),
    (lambda r: r["scan"].__setitem__("from", "2026-11-22T20:00:00Z"), "file's own time"),
])
def test_the_check_refuses_an_interference_map_the_page_could_not_draw(tmp_path, change, words):
    root = _artifact(tmp_path)
    _edit_records(root, "gnss.json", change)
    with pytest.raises(AssertionError, match=words):
        exec(compile(_check_script(root), "publish-check", "exec"), {})


@pytest.mark.parametrize(("change", "words"), [
    (lambda r: r["callsign"].__setitem__(0, "<b>x</b>"), "odd callsign"),
    (lambda r: r["lat"].__setitem__(0, -33.9), "not over Europe"),
    (lambda r: r["alt_ft"].__setitem__(0, True), "odd altitude"),
    (lambda r: r["t"].pop(), "different lengths"),
    (lambda r: r["id"].__setitem__(1, r["id"][0]), "repeated"),
    (lambda r: r["id"].__setitem__(0, [1]), "odd address"),
    (lambda r: r["type"].__setitem__(0, 5), "odd type"),
    (lambda r: r.__setitem__("gs_kt", None), "different lengths"),
    (lambda r: r.__setitem__("scan", []), "odd scan"),
    (lambda r: r["source"].__setitem__(0, ["adsb"]), "odd source"),
    (lambda r: r["track"].__setitem__(0, 360), "odd track"),
])
def test_the_check_refuses_an_aircraft_file_the_page_could_not_draw(tmp_path, change, words):
    root = _artifact(tmp_path)
    _edit_records(root, "aircraft.json", change)
    with pytest.raises(AssertionError, match=words):
        exec(compile(_check_script(root), "publish-check", "exec"), {})



@pytest.mark.parametrize("counts", [range(1, 86), range(86, 121)])
def test_the_check_accepts_every_cell_the_job_can_write(tmp_path, counts):
    """The job bands on the unrounded share and writes it rounded to 0.1: 2 of 51 aircraft is 1.96 %, written 2.0 and
    banded low. Every count up to 120 aircraft, banded by the job's own `gnss.level`, passes the check."""
    from eoatlas.feeds import gnss

    assert (round(gnss.level(51, 2)[0], 1), gnss.level(51, 2)[1]) == (2.0, "low")
    root = _artifact(tmp_path)
    path = root / "data" / "feeds" / "gnss.json"
    doc = json.loads(path.read_text())
    template = doc["records"]["cells"][0]
    edge = template["id"].split(":")[0]
    cells = []
    for n in counts:
        for d in range(n + 1):
            percent, band = gnss.level(n, d)
            cells.append({**template, "id": f"{edge}:{len(cells)},0", "aircraft": n, "degraded": d,
                          "percent": round(percent, 1), "level": band})
    doc["records"]["cells"] = cells
    doc["records"]["scan"]["aircraft"] = sum(c["aircraft"] for c in cells)
    doc["records"]["scan"]["degraded"] = sum(c["degraded"] for c in cells)
    path.write_text(json.dumps(doc))
    exec(compile(_check_script(root), "publish-check", "exec"), {})


@pytest.mark.parametrize(("change", "words"), [
    (lambda r: r["id"].__setitem__(0, "C1503"), "odd or repeated camera"),
    (lambda r: r["id"].__setitem__(1, r["id"][0]), "odd or repeated camera"),
    (lambda r: r["name"].__setitem__(0, "x" * 61), "odd camera name"),
    (lambda r: r["name"].__setitem__(0, "Inkoo\n<b>"), "odd camera name"),
    (lambda r: r["road"].__setitem__(0, True), "odd road"),
    (lambda r: r["lat"].__setitem__(0, 52.5), "not in Finland"),
    (lambda r: r["views"].__setitem__(0, ["../x"]), "odd view"),
    (lambda r: r["views"].__setitem__(0, ["C9999901"]), "odd view"),
    (lambda r: r["views"].__setitem__(0, []), "odd view"),
    (lambda r: r["lon"].pop(), "different lengths"),
])
def test_the_check_refuses_a_camera_list_the_page_could_not_open(tmp_path, change, words):
    root = _artifact(tmp_path)
    _edit_records(root, "cameras.json", change)
    with pytest.raises(AssertionError, match=words):
        exec(compile(_check_script(root), "publish-check", "exec"), {})
