"""``eoatlas-synth``: build the planted-truth store, measure its correlogram and freeze its split.

    eoatlas-synth --out data/synthetic            # full world (about 35 s, ~200 MB)
    eoatlas-synth --out /tmp/w --size 192 --sigma 4   # a small world for experiments
"""

from __future__ import annotations

import argparse
import json
import logging
from pathlib import Path

from eoatlas.store.correlogram import adopted_block_size, measure_correlogram
from eoatlas.store.split import freeze_split, make_block_split
from eoatlas.synth.store import SyntheticData, save_world
from eoatlas.synth.world import WorldConfig, build_world

log = logging.getLogger("eoatlas.synth")


def build_store(out: Path, cfg: WorldConfig, *, max_separation_cells: int = 160) -> dict:
    world = build_world(cfg)
    save_world(world, out)
    data = SyntheticData(out)
    step = cfg.cell_m * 2
    separations = [step * i for i in range(1, max_separation_cells // 2 + 1) if step * i < cfg.size * cfg.cell_m / 2]
    correlograms = {}
    for family in ("alphaearth", "siglip", "ssl4eo", "terramind", "ssl4eo_annual"):
        grid = data.embeddings(family, 1, "native").reshape(cfg.size, cfg.size, -1)
        correlograms[family] = measure_correlogram(grid, cfg.cell_m, separations, n_pairs=8000, seed=cfg.seed)
    block_m = adopted_block_size(list(correlograms.values()))
    report = {"world": "synthetic", "correlograms": {k: c.to_dict() for k, c in correlograms.items()},
              "adopted_block_m": block_m}
    (out / "correlogram.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    if block_m is None:
        raise SystemExit("the correlogram never reaches the null inside this region: report it, do not shrink "
                         "the block (MILESTONES P8-M1); use a larger world")
    grid = data.grid("native")
    split = make_block_split(grid.all_centres(), block_m, origin=(grid.x0, grid.y0), n_folds=5, seed=cfg.seed)
    digest = freeze_split(split, out / "split.json")
    report.update({"split_sha256": digest, "n_blocks": len(split.folds)})
    return report


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", type=Path, default=Path("data/synthetic"))
    parser.add_argument("--size", type=int, default=WorldConfig.size)
    parser.add_argument("--sigma", type=float, default=WorldConfig.env_sigma_cells)
    parser.add_argument("--seed", type=int, default=WorldConfig.seed)
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    cfg = WorldConfig(size=args.size, env_sigma_cells=args.sigma, seed=args.seed)
    report = build_store(args.out, cfg)
    log.info("store: %s", args.out)
    log.info("block size (adopted, largest over families): %.0f m; %d blocks", report["adopted_block_m"], report["n_blocks"])
    log.info("split_sha256: %s", report["split_sha256"])
    return 0


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
