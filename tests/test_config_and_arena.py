"""Row configs refuse what the docs forbid; the Arena runner refuses a changed experiment; rows run end to end."""

import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from eoatlas.config import config_sha256, load_row, resolve
from eoatlas.evaluation.arena import ProtocolError, check_protocol_committed, read_protocol, run_row
from eoatlas.evaluation.compare import arena_table, compare_all

ROOT = Path(__file__).resolve().parents[1]
ROWS = ROOT / "configs" / "synthetic"


def test_all_fourteen_rows_resolve_and_row_six_is_skipped():
    rows = sorted(ROWS.glob("row*.yaml"))
    assert len(rows) == 14
    parsed = {load_row(p).row: load_row(p) for p in rows}
    assert sorted(parsed) == list(range(1, 15))
    assert parsed[6].skip_reason and parsed[11].retrieval.exclusion is False and parsed[11].habitat.split == "random"
    assert parsed[13].habitat.background == "uniform" and parsed[14].habitat.background == "target_group"


def _write(tmp_path: Path, body: str, name: str = "row.yaml") -> Path:
    (tmp_path / "base.yaml").write_text((ROWS / "base.yaml").read_text())
    path = tmp_path / name
    path.write_text(body)
    return path


@pytest.mark.parametrize("body, message", [
    ("extends: base.yaml\nname: x\nrow: 99\ntitle: t\nquestion: q\nfamily: alphaearth\nsurprise: 1\n", "Extra inputs"),
    ("extends: base.yaml\nname: x\nrow: 99\ntitle: t\nquestion: q\nfamily: alphaearth\nretrieval: {query: text}\n", "SigLIP"),
    ("extends: base.yaml\nname: x\nrow: 99\ntitle: t\nquestion: q\nfamily: siglip\nretrieval: {query: bridge}\n", "alphaearth"),
])
def test_invalid_rows_are_rejected(tmp_path, body, message):
    with pytest.raises((ValidationError, ValueError), match=message):
        load_row(_write(tmp_path, body))


def test_extends_cycle_and_hash_stability(tmp_path):
    (tmp_path / "a.yaml").write_text("extends: b.yaml\n")
    (tmp_path / "b.yaml").write_text("extends: a.yaml\n")
    with pytest.raises(ValueError, match="cycle"):
        resolve(tmp_path / "a.yaml")
    raw = resolve(ROWS / "row07_alphaearth.yaml") if (ROWS / "row07_alphaearth.yaml").exists() else resolve(sorted(ROWS.glob("row07_*.yaml"))[0])
    assert config_sha256(raw) == config_sha256(dict(reversed(list(raw.items()))))


# ------------------------------------------------------------------ the runner on a tiny planted world


@pytest.fixture(scope="module")
def tiny(tmp_path_factory):
    from eoatlas.synth.cli import build_store
    from eoatlas.synth.store import SyntheticData
    from eoatlas.synth.world import WorldConfig

    root = tmp_path_factory.mktemp("arena")
    report = build_store(root / "store", WorldConfig(size=96, env_sigma_cells=3, group_records=2500))
    protocol = root / "protocol.md"
    protocol.write_text(f"- split_sha256: {report['split_sha256']}\n- exclusion_radius_m: {report['adopted_block_m']}\n- kappa: 5\n")
    return SyntheticData(root / "store"), protocol, root / "store" / "split.json", root


FAST = {"evaluation": {"n_boot": 50, "latency_queries": 10, "latency_warmup": 1},
        "retrieval": {"queries_per_class": 4}, "habitat": {"seeds": [0], "n_background": 1500}}


def _row(n: int) -> Path:
    return sorted(ROWS.glob(f"row{n:02d}_*.yaml"))[0]


def test_runner_refuses_an_uncommitted_protocol(tiny):
    data, protocol, split, root = tiny
    with pytest.raises(ProtocolError, match="not committed"):
        run_row(_row(7), data, protocol_path=protocol, split_path=split, out_dir=root / "out")


def test_runner_refuses_a_changed_split(tiny, tmp_path):
    data, protocol, split, _ = tiny
    tampered = tmp_path / "split.json"
    raw = json.loads(split.read_text())
    raw["seed"] = raw.get("seed", 0) + 1
    tampered.write_text(json.dumps(raw))
    with pytest.raises(Exception, match=r"changed experiment|sha256"):
        run_row(_row(7), data, protocol_path=protocol, split_path=tampered, out_dir=tmp_path,
                allow_uncommitted_protocol=True, overrides=FAST)


def test_rows_run_end_to_end_and_compare(tiny):
    data, protocol, split, root = tiny
    out = root / "out"
    for n in (1, 6, 7, 11, 13, 14):
        rec = run_row(_row(n), data, protocol_path=protocol, split_path=split, out_dir=out,
                      allow_uncommitted_protocol=True, overrides=FAST)
        assert rec["protocol_committed"] is False and rec["overrides"] == FAST
        if n == 6:
            assert rec["skipped"] and rec["metrics"] == {}
    r7 = json.loads((out / "row07.json").read_text())
    for metric in ("p_at_k", "ap", "boyce", "auc", "change_ap"):
        m = r7["metrics"][metric]
        assert m["lower"] <= m["point"] <= m["upper"]
    comparisons = compare_all(out, n_boot=50)
    assert comparisons["row11-row07"]["metrics"]["p_at_k"]["available"]
    # Row 8 did not run, so its comparison cannot be made: it is omitted or marked unavailable, never invented.
    absent = comparisons.get("row07-row08")
    assert absent is None or not absent["metrics"]["p_at_k"]["available"]
    table = arena_table(out)
    assert "Synthetic" in table or "synthetic" in table


def test_protocol_must_state_its_fields(tmp_path):
    p = tmp_path / "protocol.md"
    p.write_text("- split_sha256: abc\n- kappa: 5\n")
    with pytest.raises(ProtocolError, match="exclusion_radius_m"):
        read_protocol(p)
    p.write_text("- split_sha256: abc\n- exclusion_radius_m: 100\n- kappa: 5\n")
    with pytest.raises(ProtocolError):
        check_protocol_committed(read_protocol(p))
