"""The feeds workflow's publish check (.github/workflows/feeds.yml), run here against the committed samples: it is
all or nothing, so a check that refused a good file would stop every feed from being published."""

from __future__ import annotations

import gzip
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
