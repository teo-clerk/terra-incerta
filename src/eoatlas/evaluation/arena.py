"""The Arena runner (doc 09 §2): one row in, one result file and one payload file out.

The runner refuses to start when the split's hash differs from the one written in the protocol, when the
protocol is not committed (unless explicitly allowed for a dry run), or when the row is not declared. Every
result file carries the protocol hash, the split hash, the config hash and the git commit.
"""

from __future__ import annotations

import gzip
import json
import re
import subprocess
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import numpy as np

from eoatlas.config import ArenaRow, _deep_merge, config_sha256, resolve
from eoatlas.evaluation.bootstrap import BlockedSample, block_bootstrap
from eoatlas.evaluation.data import ArenaData
from eoatlas.evaluation.tasks import (
    auc_metric,
    boyce_metric,
    change_ap_metric,
    macro_ratio,
    run_change,
    run_habitat,
    run_retrieval,
)
from eoatlas.store.split import load_split, sha256_file

METRICS = {"p_at_k": macro_ratio, "ap": macro_ratio, "boyce": boyce_metric, "auc": auc_metric,
           "change_ap": change_ap_metric}


class ProtocolError(RuntimeError):
    """The run would not be covered by the pre-registered protocol."""


@dataclass(frozen=True)
class Protocol:
    path: Path
    sha256: str
    split_sha256: str
    exclusion_radius_m: float
    kappa: float


def read_protocol(path: Path | str) -> Protocol:
    """Parse the machine-readable lines of a protocol: ``split_sha256:``, ``exclusion_radius_m:``, ``kappa:``."""
    path = Path(path)
    text = path.read_text(encoding="utf-8")

    def field(name: str) -> str:
        match = re.search(rf"^\s*[-*]?\s*`?{name}`?\s*:\s*`?([^`\s]+)`?", text, flags=re.MULTILINE)
        if match is None:
            raise ProtocolError(f"{path} does not state `{name}:`")
        return match.group(1)

    return Protocol(path, sha256_file(path), field("split_sha256"), float(field("exclusion_radius_m")),
                    float(field("kappa")))


def _git(*args: str, cwd: Path) -> str | None:
    try:
        return subprocess.run(["git", *args], cwd=cwd, capture_output=True, text=True, check=True).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return None


def check_protocol_committed(protocol: Protocol) -> dict[str, Any]:
    """The protocol must be tracked and unmodified, so its commit predates every result it governs."""
    cwd = protocol.path.resolve().parent
    tracked = _git("ls-files", "--error-unmatch", protocol.path.name, cwd=cwd)
    if tracked is None:
        raise ProtocolError(f"{protocol.path} is not committed; commit it before any row runs (doc 06 §8)")
    if _git("status", "--porcelain", "--", protocol.path.name, cwd=cwd):
        raise ProtocolError(f"{protocol.path} has uncommitted changes; record a deviation instead (doc 06 §8)")
    return {"protocol_commit": _git("log", "-1", "--format=%H %cI", "--", protocol.path.name, cwd=cwd)}


def run_row(row_path: Path | str, data: ArenaData, *, protocol_path: Path | str, split_path: Path | str,
            out_dir: Path | str, allow_uncommitted_protocol: bool = False,
            overrides: dict[str, Any] | None = None) -> dict[str, Any]:
    """Run one row. ``overrides`` (tests and dry runs only) are deep-merged and recorded in the result."""
    raw = resolve(row_path)
    if overrides:
        raw = _deep_merge(raw, overrides)
    row = ArenaRow.model_validate(raw)
    if row.world != data.world:
        raise ProtocolError(f"{row.name} is declared for the {row.world} world, data is {data.world}")
    protocol = read_protocol(protocol_path)
    git_info = {} if allow_uncommitted_protocol else check_protocol_committed(protocol)
    split = load_split(split_path, expected_sha256=protocol.split_sha256)
    started = datetime.now(UTC).isoformat(timespec="seconds")
    repo = Path(row_path).resolve().parent
    record: dict[str, Any] = {
        "world": data.world, "row": row.row, "name": row.name, "title": row.title, "question": row.question,
        "config": raw, "config_sha256": config_sha256(raw), "split_sha256": protocol.split_sha256,
        "protocol_sha256": protocol.sha256, "exclusion_radius_m": protocol.exclusion_radius_m,
        "git_commit": _git("rev-parse", "HEAD", cwd=repo), "git_dirty": bool(_git("status", "--porcelain", cwd=repo)),
        "protocol_committed": not allow_uncommitted_protocol, "overrides": overrides or {}, **git_info,
        "started": started, "skipped": row.skip_reason is not None, "skip_reason": row.skip_reason,
        "metrics": {}, "extras": {},
    }
    payloads: dict[str, dict[int, Any]] = {}
    if row.skip_reason is None:
        if row.retrieval.enabled:
            r = run_retrieval(data, row, split, protocol.exclusion_radius_m)
            payloads.update(r.payloads)
            record["extras"]["retrieval"] = r.extras
        if row.habitat.enabled:
            h = run_habitat(data, row, split)
            payloads.update(h.payloads)
            record["extras"]["habitat"] = h.extras
        if row.change.enabled:
            c = run_change(data, row, split)
            payloads.update(c.payloads)
            record["extras"]["change"] = c.extras
        ev = row.evaluation
        for metric, blocks in payloads.items():
            interval = block_bootstrap(BlockedSample(dict(blocks), METRICS[metric]), n_boot=ev.n_boot,
                                       alpha=ev.alpha, seed=ev.seed)
            record["metrics"][metric] = {**interval.to_dict(), "n_blocks": len(blocks)}
    record["finished"] = datetime.now(UTC).isoformat(timespec="seconds")
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / f"row{row.row:02d}.json").write_text(json.dumps(_plain(record), indent=2), encoding="utf-8")
    with gzip.open(out_dir / f"row{row.row:02d}.payload.json.gz", "wt", encoding="utf-8") as fh:
        json.dump(_plain({m: {str(b): p for b, p in blocks.items()} for m, blocks in payloads.items()}), fh)
    return record


def load_payloads(out_dir: Path | str, row: int) -> dict[str, dict[int, Any]]:
    """Read a row's payloads back with arrays restored, for paired comparisons."""
    path = Path(out_dir) / f"row{row:02d}.payload.json.gz"
    with gzip.open(path, "rt", encoding="utf-8") as fh:
        raw = json.load(fh)
    out: dict[str, dict[int, Any]] = {}
    for metric, blocks in raw.items():
        if metric in ("boyce", "auc"):
            out[metric] = {int(b): {sp: [(np.asarray(p), np.asarray(a)) for p, a in seeds] for sp, seeds in v.items()}
                           for b, v in blocks.items()}
        elif metric == "change_ap":
            out[metric] = {int(b): (np.asarray(v[0]), np.asarray(v[1])) for b, v in blocks.items()}
        else:
            out[metric] = {int(b): [tuple(r) for r in v] for b, v in blocks.items()}
    return out


def _plain(value: Any) -> Any:
    if isinstance(value, dict):
        return {str(k): _plain(v) for k, v in value.items()}
    if isinstance(value, list | tuple):
        return [_plain(v) for v in value]
    if isinstance(value, np.ndarray):
        return value.tolist()
    if isinstance(value, np.integer):
        return int(value)
    if isinstance(value, np.floating):
        return None if not np.isfinite(value) else float(value)
    if isinstance(value, float) and not np.isfinite(value):
        return None
    return value
