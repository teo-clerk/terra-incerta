"""``eoatlas-lab``: the data behind The Lab and the Arena page, computed here so the browser only draws it.

Every number a toy shows comes from a file this command writes, from the same code the tests check:

- ``fixtures``  SGP4 sub-satellite points from the Vallado-verified Python ``sgp4`` package, so the browser's
                satellite.js propagation is tested against it (``web/src/satellites/orbit.test.ts``);
- ``orbit``     the measured SGP4 error curve for the stale-orbit toy (from ``reports/orbits/sgp4_error.json``);
- ``cheat``     precision at k against the exclusion radius on the synthetic world: the leakage row as a slider;
- ``habitat``   one species' map fitted with uniform and with target-group background, beside the planted truth
                and the observers' map: "animals or observers";
- ``arena``     the synthetic Arena results and paired comparisons for the Arena page.
"""

from __future__ import annotations

import argparse
import base64
import json
import logging
from datetime import UTC, datetime, timedelta
from pathlib import Path

import numpy as np
from pyproj import Transformer

from eoatlas.evaluation.metrics import evaluate_query
from eoatlas.evaluation.tasks import query_cells
from eoatlas.habitat.model import choose_l2, fit_logistic, target_group_background, uniform_background
from eoatlas.orbits.frames import teme_to_ecef
from eoatlas.orbits.validate import satrec_from_omm
from eoatlas.synth.store import SyntheticData

log = logging.getLogger("eoatlas.lab")
OUT = Path("web/public/data/lab")
FIXTURE = Path("web/src/satellites/sgp4_fixture.json")
_ECEF_TO_GEODETIC = Transformer.from_crs("EPSG:4978", "EPSG:4979", always_xy=True)

#: Radii (m) the cheat-mode slider steps through; the last is the adopted exclusion radius.
CHEAT_RADII_M = (0, 250, 500, 1000, 2000, 4000, 8000, 13500)
#: Species shown in "animals or observers": a bird recorded near roads and wetlands, and a moth whose driver
#: (night temperature) no embedding sees. The sensitive carnivore is never mapped publicly, even synthetically.
HABITAT_SPECIES = ("wetland_heron", "night_moth", "meadow_orchid")


def _write(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    # allow_nan=False: a NaN would be invalid JSON that the browser's JSON.parse rejects.
    path.write_text(json.dumps(payload, separators=(",", ":"), allow_nan=False), encoding="utf-8")
    log.info("wrote %s (%.0f kB)", path, path.stat().st_size / 1e3)


def _u8(values: np.ndarray) -> str:
    """A [0, 1] map as base64 uint8 (255 = no data), row-major."""
    v = np.where(np.isfinite(values), np.clip(values, 0, 1) * 254, 255).astype(np.uint8)
    return base64.b64encode(v.tobytes()).decode("ascii")


# ---------------------------------------------------------------------------------- fixtures


def sgp4_fixture(elements_path: Path, norads: tuple[int, ...] = (60989, 62261, 66315), points: int = 6) -> list[dict]:
    """Sub-satellite points (WGS84) from Python SGP4 + TEME→ECEF, at epoch and up to two days after, each with the
    elements it was computed from: the published elements.json is refreshed, and the comparison must not move with it."""
    elements = json.loads(elements_path.read_text(encoding="utf-8"))
    by_id = {s["norad"]: s for s in elements["satellites"]}
    out = []
    for norad in norads:
        record = by_id.get(norad)
        if record is None or not record.get("omm"):
            raise ValueError(f"satellite {norad} has no elements in {elements_path}; choose another for the fixture")
        sat = satrec_from_omm(record["omm"])
        epoch = datetime.fromisoformat(record["epoch"].replace("Z", "+00:00"))
        pts = []
        for i in range(points):
            t = epoch + timedelta(minutes=577 * i)
            jd_whole = 2440587.5 + (t.timestamp() // 86400)
            frac = (t.timestamp() % 86400) / 86400
            err, r, v = sat.sgp4(jd_whole, frac)
            if err:
                raise RuntimeError(f"SGP4 error {err} for {norad} at {t}")
            r_ecef, _ = teme_to_ecef(np.array(r), np.array(v), t)
            lon, lat, h = _ECEF_TO_GEODETIC.transform(*(r_ecef * 1000.0))
            pts.append({"time": t.isoformat().replace("+00:00", "Z"), "lat": lat, "lon": lon, "height_km": h / 1000.0})
        out.append({"norad": norad, "record": record, "points": pts})
    return out


# ---------------------------------------------------------------------------------- orbit


def stale_orbit(report_path: Path) -> dict:
    """The measured error curve, thinned for the browser, and the fitted models."""
    report = json.loads(report_path.read_text(encoding="utf-8"))
    satellites = {}
    for name, sat in report["satellites"].items():
        samples = sorted(sat["samples"], key=lambda s: s["age_days"])
        step = max(1, len(samples) // 120)
        thinned = samples[::step]
        if thinned[-1] is not samples[-1]:
            thinned.append(samples[-1])  # the oldest sample is the one that caps t*: never drop it
        satellites[name] = {
            "model": {k: sat[k] for k in ("e0_km", "growth_km_per_day", "quad_e0_km", "quad_c_km_per_day2",
                                          "max_measured_age_days", "age_limit_days", "age_limit_set_by") if k in sat},
            "samples": [{"age_days": round(s["age_days"], 3), "horizontal_km": round(s["horizontal_km"], 3),
                         "along_km": round(s["along_km"], 3), "cross_km": round(s["cross_km"], 3),
                         "radial_km": round(s["radial_km"], 3)} for s in thinned],
        }
    return {"measured": report.get("measured"), "method": report.get("method"), "swath_km": report.get("swath_km"),
            "epsilon": report.get("epsilon"), "fleet_model": report["fleet_model"], "satellites": satellites}


# ---------------------------------------------------------------------------------- cheat mode


def cheat_curve(data: SyntheticData, family: str = "alphaearth", per_class: int = 8, k: int = 100, seed: int = 2026) -> dict:
    """Macro P@k at each exclusion radius, for one family on native cells: what switching the radius off buys."""
    vectors = data.embeddings(family, 1, "native").astype(np.float32)
    coords = data.grid("native").all_centres()
    queries = query_cells(data, per_class, seed)
    by_radius: dict[int, list[float]] = {r: [] for r in CHEAT_RADII_M}
    per_class_out: dict[str, dict[int, float]] = {}
    for cls, cells in queries.items():
        labels = data.labels(cls, "native")
        sums = {r: 0.0 for r in CHEAT_RADII_M}
        for q in cells:
            sims = vectors @ vectors[q]
            for r in CHEAT_RADII_M:
                sums[r] += evaluate_query(sims, labels, coords, int(q), k=k, exclusion_radius_m=float(r)).precision_at_k
        per_class_out[cls] = {r: sums[r] / len(cells) for r in CHEAT_RADII_M}
        for r in CHEAT_RADII_M:
            by_radius[r].append(per_class_out[cls][r])
    return {
        "family": family, "k": k, "queries_per_class": per_class, "radii_m": list(CHEAT_RADII_M),
        "macro_p_at_k": [float(np.mean(by_radius[r])) for r in CHEAT_RADII_M],
        "per_class": {c: [round(v[r], 4) for r in CHEAT_RADII_M] for c, v in per_class_out.items()},
        "note": "Synthetic world with planted per-object signatures. The adopted radius equals the block size.",
    }


# ---------------------------------------------------------------------------------- animals or observers


def _rank(values: np.ndarray) -> np.ndarray:
    """Average ranks scaled to [0, 1]; ties share a rank (no index-order gradient), NaN stays NaN."""
    from scipy.stats import rankdata

    out = np.full(values.shape, np.nan)
    finite = np.isfinite(values)
    if finite.sum() > 1:
        r = rankdata(values[finite], method="average")
        out[finite] = (r - 1) / (finite.sum() - 1)
    return out


def _spearman(a: np.ndarray, b: np.ndarray) -> float:
    """Spearman's rho with tie-aware average ranks, over cells finite in both."""
    from scipy.stats import spearmanr

    ok = np.isfinite(a) & np.isfinite(b)
    return float(spearmanr(a[ok], b[ok]).statistic)


def habitat_maps(data: SyntheticData, family: str = "alphaearth", m: int = 10_000, seed: int = 2026) -> dict:
    """For each shown species: truth, observer effort, and the uniform and target-group maps, all as ranks."""
    level = "served"
    grid = data.grid(level)
    features = data.embeddings(family, 1, level).astype(np.float64)
    valid = np.flatnonzero(np.all(np.isfinite(features), axis=1))
    species_out = {}
    for sp in HABITAT_SPECIES:
        presences = data.presence_cells(sp, level)
        group = data.group_record_cells(sp, level)
        effort = np.bincount(group, minlength=features.shape[0]).astype(np.float64)
        maps = {}
        for name, bg in (("uniform", uniform_background(valid, m, seed)), ("target_group", target_group_background(group, m, seed))):
            folds = np.random.default_rng(seed).integers(0, 3, size=features.shape[0])
            l2 = choose_l2(features, presences, bg, folds, grid=(0.1, 1.0, 10.0))
            decision = fit_logistic(features[presences], features[bg], l2).decision(features)
            maps[name] = _rank(decision)
        truth = data.truth_intensity(sp, level)
        species_out[sp] = {
            "records": int(presences.size),
            "truth": _u8(_rank(truth)),
            "observers": _u8(_rank(np.log1p(effort))),
            "uniform": _u8(maps["uniform"]),
            "target_group": _u8(maps["target_group"]),
            "spearman_with_truth": {k: _spearman(truth, v) for k, v in maps.items()},
            "spearman_with_observers": {k: _spearman(effort, v) for k, v in maps.items()},
        }
    return {"family": family, "height": grid.height, "width": grid.width, "cell_m": grid.cell_m,
            "encoding": "base64 uint8 rank ×254, 255 = no data, row-major from the north", "species": species_out}


# ---------------------------------------------------------------------------------- arena


def arena_summary(arena_dir: Path, protocol_path: Path) -> dict:
    rows = []
    for path in sorted(arena_dir.glob("row[0-9][0-9].json")):
        rec = json.loads(path.read_text(encoding="utf-8"))
        extras = rec.get("extras", {})
        retrieval = extras.get("retrieval", {})
        habitat = extras.get("habitat", {})
        rows.append({
            "row": rec["row"], "title": rec.get("title"), "question": rec.get("question"),
            "family": rec.get("config", {}).get("family"), "level": rec.get("config", {}).get("level"),
            "skipped": rec.get("skip_reason"), "metrics": rec.get("metrics", {}),
            "protocol_committed": rec.get("protocol_committed"),
            "per_class_p_at_k": {k: v.get("p_at_k") for k, v in retrieval.get("per_class", {}).items()},
            "storage_bytes": retrieval.get("storage_bytes"), "p95_ms": retrieval.get("p95_ms"),
            "per_species": {k: {"boyce": v.get("boyce"), "truth_spearman": v.get("truth_spearman")}
                            for k, v in habitat.get("per_species", {}).items()},
        })
    comparisons_path = arena_dir / "comparisons.json"
    comparisons = json.loads(comparisons_path.read_text(encoding="utf-8")) if comparisons_path.exists() else {}
    return {"world": "synthetic", "generated": datetime.now(UTC).isoformat(timespec="seconds"),
            "protocol": protocol_path.read_text(encoding="utf-8") if protocol_path.exists() else None,
            "rows": sorted(rows, key=lambda r: r["row"]), "comparisons": comparisons,
            "disclaimer": "Synthetic world with planted truth: these numbers test the pipeline, not the Earth."}


# ---------------------------------------------------------------------------------- cli


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("what", choices=("fixtures", "orbit", "cheat", "habitat", "arena", "all"))
    parser.add_argument("--store", type=Path, default=Path("data/synthetic"))
    parser.add_argument("--out", type=Path, default=OUT)
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    todo = ("fixtures", "orbit", "cheat", "habitat", "arena") if args.what == "all" else (args.what,)
    data = SyntheticData(args.store) if {"cheat", "habitat"} & set(todo) else None
    for what in todo:
        if what == "fixtures":
            FIXTURE.write_text(json.dumps(sgp4_fixture(Path("web/public/data/elements.json")), indent=1), encoding="utf-8")
            log.info("wrote %s", FIXTURE)
        elif what == "orbit":
            _write(args.out / "stale_orbit.json", stale_orbit(Path("reports/orbits/sgp4_error.json")))
        elif what == "cheat":
            _write(args.out / "cheat.json", cheat_curve(data))
        elif what == "habitat":
            _write(args.out / "habitat.json", habitat_maps(data))
        elif what == "arena":
            _write(args.out.parent / "arena.json",
                   arena_summary(Path("reports/synthetic/arena"), Path("reports/synthetic/protocol.md")))
    return 0


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())


__all__ = ["arena_summary", "cheat_curve", "habitat_maps", "sgp4_fixture", "stale_orbit"]
