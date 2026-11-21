"""``eoatlas-arena``: run rows, the paired comparisons and the table.

    eoatlas-arena run --world synthetic                 # rows in the order of doc 09 §2: 1, 7, 11, then the rest
    eoatlas-arena run --world synthetic --rows 7 11
    eoatlas-arena compare --world synthetic
    eoatlas-arena table --world synthetic
"""

from __future__ import annotations

import argparse
import json
import logging
from pathlib import Path

from eoatlas.evaluation.arena import ProtocolError, run_row
from eoatlas.evaluation.compare import arena_table, compare_all

log = logging.getLogger("eoatlas.arena")
ORDER = (1, 7, 11, 2, 3, 4, 5, 6, 8, 9, 10, 12, 13, 14)
WORLDS = {
    "synthetic": {"configs": Path("configs/synthetic"), "protocol": Path("reports/synthetic/protocol.md"),
                  "out": Path("reports/synthetic/arena"), "store": Path("data/synthetic")},
}


def _row_path(configs: Path, row: int) -> Path:
    matches = sorted(configs.glob(f"row{row:02d}_*.yaml"))
    if len(matches) != 1:
        raise SystemExit(f"expected one config for row {row} in {configs}, found {len(matches)}")
    return matches[0]


def _run(args: argparse.Namespace) -> int:
    paths = WORLDS[args.world]
    store = args.store or paths["store"]
    if args.world == "synthetic":
        from eoatlas.synth.store import SyntheticData

        data = SyntheticData(store)
    else:  # pragma: no cover - the real store arrives with P8-M1
        raise SystemExit("the real layer store does not exist yet (P8-M1)")
    rows = args.rows or list(ORDER)
    for row in rows:
        record = run_row(_row_path(paths["configs"], row), data, protocol_path=paths["protocol"],
                         split_path=store / "split.json", out_dir=paths["out"],
                         allow_uncommitted_protocol=args.allow_uncommitted_protocol)
        summary = {k: round(v["point"], 3) for k, v in record["metrics"].items() if v["point"] is not None}
        log.info("row %02d %-40s %s", row, record["title"][:40], "skipped" if record["skipped"] else summary)
        if row == 11 and 7 in rows and not args.no_leakage_stop:
            ref = json.loads((paths["out"] / "row07.json").read_text())
            if record["metrics"]["p_at_k"]["point"] <= ref["metrics"]["p_at_k"]["point"]:
                raise ProtocolError("row 11 does not exceed row 7: the exclusion radius or the split is not doing "
                                    "what we think. Stop and fix it before interpreting anything (MILESTONES P8-M5).")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    run = sub.add_parser("run")
    run.add_argument("--world", choices=sorted(WORLDS), default="synthetic")
    run.add_argument("--rows", type=int, nargs="*")
    run.add_argument("--store", type=Path)
    run.add_argument("--allow-uncommitted-protocol", action="store_true",
                     help="dry run only: results are marked protocol_committed=false")
    run.add_argument("--no-leakage-stop", action="store_true")
    for name in ("compare", "table"):
        p = sub.add_parser(name)
        p.add_argument("--world", choices=sorted(WORLDS), default="synthetic")
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    if args.command == "run":
        return _run(args)
    out = WORLDS[args.world]["out"]
    if args.command == "compare":
        compare_all(out)
    table = arena_table(out)
    (out.parent / "arena.md").write_text(table, encoding="utf-8")
    log.info("%s", table)
    return 0


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
