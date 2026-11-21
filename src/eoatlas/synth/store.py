"""Write the synthetic world as a layer store with a checksummed manifest, and serve it to the Arena.

The store has the shape the real one will have (doc 05): float16 embedding grids per family and year, the
non-learned features, label fractions, records, and ``manifest.json`` listing every file with its SHA-256.
"""

from __future__ import annotations

import hashlib
import json
from dataclasses import asdict
from pathlib import Path

import numpy as np

from eoatlas.evaluation.data import Level
from eoatlas.store.grid import Grid
from eoatlas.store.pyramid import aggregate
from eoatlas.synth import world as W

MANIFEST = "manifest.json"
#: WorldCover-like classes for the habitat baseline: each material maps to the class a land-cover map shows.
LAND_COVER_OF: dict[str, str] = {
    "forest": "tree", "cropland": "crop", "grassland": "grass", "urban": "built", "water": "water",
    "wetland": "wetland", "bare": "bare", "solar_farm": "built", "quarry": "bare", "airport": "built",
    "greenhouse": "crop", "vineyard_n": "crop", "vineyard_s": "crop", "golf_course": "grass", "orchard": "tree",
    "burnt": "tree",
}
LC_CLASSES = ("tree", "crop", "grass", "built", "water", "wetland", "bare")


def _sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def save_world(world: W.World, root: Path | str) -> Path:
    root = Path(root)
    root.mkdir(parents=True, exist_ok=True)
    files: dict[str, np.ndarray] = {"env.npy": world.env.astype(np.float32), "burn_mapped.npy": world.burn_mapped.astype(np.float32)}
    for year, frac in world.fractions.items():
        files[f"fractions_y{year}.npy"] = frac.astype(np.float32)
        files[f"floor_y{year}.npy"] = world.floor[year]
    for (family, year), emb in world.embeddings.items():
        files[f"emb_{family}_y{year}.npy"] = emb.astype(np.float16)
    for sp, lam in world.intensity.items():
        files[f"truth_{sp}.npy"] = lam.astype(np.float32)
    for name, arr in files.items():
        np.save(root / name, arr)
    (root / "text.json").write_text(json.dumps({k: v.tolist() for k, v in world.text.items()}), encoding="utf-8")
    (root / "records.json").write_text(json.dumps({
        "species": {k: v.tolist() for k, v in world.records.items()},
        "groups": {k: v.tolist() for k, v in world.group_records.items()},
        "species_group": {s.key: s.group for s in W.SPECIES},
        "sensitive": [s.key for s in W.SPECIES if s.sensitive],
    }), encoding="utf-8")
    entries = {p.name: _sha(p) for p in sorted(root.iterdir()) if p.name != MANIFEST}
    manifest = {"world": "synthetic", "config": asdict(world.cfg), "families": sorted({f for f, _ in world.embeddings}),
                "files": entries}
    (root / MANIFEST).write_text(json.dumps(manifest, indent=2, sort_keys=True), encoding="utf-8")
    return root / MANIFEST


def verify_manifest(root: Path | str) -> dict:
    """Load the manifest and check every file's checksum; raise on the first mismatch or missing file."""
    root = Path(root)
    manifest = json.loads((root / MANIFEST).read_text(encoding="utf-8"))
    for name, digest in manifest["files"].items():
        path = root / name
        if not path.is_file():
            raise FileNotFoundError(f"{path} listed in the manifest is missing")
        if _sha(path) != digest:
            raise ValueError(f"{path} does not match its manifest checksum")
    return manifest


class SyntheticData:
    """The :class:`eoatlas.evaluation.data.ArenaData` interface over a saved (or in-memory) synthetic world."""

    world = "synthetic"

    def __init__(self, root: Path | str | None = None, *, world: W.World | None = None, verify: bool = True) -> None:
        if (root is None) == (world is None):
            raise ValueError("give exactly one of a store root or an in-memory world")
        self._root = Path(root) if root is not None else None
        self._world = world
        if self._root is not None:
            manifest = verify_manifest(self._root) if verify else json.loads((self._root / MANIFEST).read_text())
            self.cfg = W.WorldConfig(**manifest["config"])
            rec = json.loads((self._root / "records.json").read_text(encoding="utf-8"))
            self._text = {k: np.asarray(v) for k, v in json.loads((self._root / "text.json").read_text()).items()}
        else:
            self.cfg = world.cfg
            rec = {"species": {k: v.tolist() for k, v in world.records.items()},
                   "groups": {k: v.tolist() for k, v in world.group_records.items()},
                   "species_group": {s.key: s.group for s in W.SPECIES},
                   "sensitive": [s.key for s in W.SPECIES if s.sensitive]}
            self._text = dict(world.text)
        self._records = {k: np.asarray(v, dtype=np.int64) for k, v in rec["species"].items()}
        self._groups = {k: np.asarray(v, dtype=np.int64) for k, v in rec["groups"].items()}
        self._species_group = rec["species_group"]
        self.sensitive = tuple(rec["sensitive"])
        s = self.cfg.size
        self._native = Grid(0.0, s * self.cfg.cell_m, self.cfg.cell_m, s, s)
        self._cache: dict[tuple, np.ndarray] = {}

    # ---------------------------------------------------------------- raw arrays
    def _array(self, name: str) -> np.ndarray:
        if ("raw", name) not in self._cache:
            if self._root is not None:
                arr = np.load(self._root / f"{name}.npy")
            else:
                w = self._world
                arr = {"env": w.env, "burn_mapped": w.burn_mapped,
                       **{f"fractions_y{y}": f for y, f in w.fractions.items()},
                       **{f"floor_y{y}": f for y, f in w.floor.items()},
                       **{f"emb_{fam}_y{y}": e for (fam, y), e in w.embeddings.items()},
                       **{f"truth_{k}": v for k, v in w.intensity.items()}}[name]
            self._cache[("raw", name)] = np.asarray(arr, dtype=np.float32)
        return self._cache[("raw", name)]

    def _mean_up(self, arr: np.ndarray, level: Level) -> np.ndarray:
        """Area-weighted mean over coarse cells for continuous fields; identity at native."""
        if level == "native":
            return arr.reshape(self.cfg.size**2, -1)
        f = self.cfg.coarse_factor
        h = self.cfg.size // f
        return arr.reshape(h, f, h, f, -1).mean(axis=(1, 3)).reshape(h * h, -1)

    # ---------------------------------------------------------------- interface
    def grid(self, level: Level) -> Grid:
        return self._native if level == "native" else self._native.coarsen(self.cfg.coarse_factor)

    def embeddings(self, family: str, year: int, level: Level) -> np.ndarray:
        key = ("emb", family, year, level)
        if key not in self._cache:
            native = self._array(f"emb_{family}_y{year}")
            if level == "native":
                out = native.reshape(-1, native.shape[-1])
            else:  # the pyramid aggregates from native vectors (doc 05 §3)
                out = aggregate(native, self.cfg.coarse_factor).vectors.reshape(-1, native.shape[-1])
            self._cache[key] = np.asarray(out, dtype=np.float32)
        return self._cache[key]

    def homogeneity(self, family: str, year: int) -> np.ndarray:
        """The served level's homogeneity band ‖m‖ (doc 01 §5)."""
        return aggregate(self._array(f"emb_{family}_y{year}"), self.cfg.coarse_factor).homogeneity.ravel()

    def floor_features(self, year: int, level: Level) -> np.ndarray:
        return self._mean_up(self._array(f"floor_y{year}"), level)

    def fractions(self, year: int, level: Level) -> np.ndarray:
        return self._mean_up(self._array(f"fractions_y{year}"), level)

    def env_covariates(self, level: Level) -> np.ndarray:
        frac = self.fractions(1, level)
        lc = np.zeros((frac.shape[0], len(LC_CLASSES)), dtype=np.float32)
        for mat, cls in LAND_COVER_OF.items():
            lc[:, LC_CLASSES.index(cls)] += frac[:, W.M[mat]]
        env = self._array("env")
        named = np.stack([env[..., W.E["elevation"]], W.slope(env), env[..., W.E["night_temp"]]], axis=-1)
        return np.concatenate([lc, self._mean_up(named, level)], axis=1)

    def class_names(self) -> tuple[str, ...]:
        return tuple(W.CLASSES)

    def labels(self, cls: str, level: Level) -> np.ndarray:
        frac = self.fractions(1, level)
        f = sum(frac[:, W.M[m]] for m in W.CLASSES[cls])
        out = np.full(f.shape, -1, dtype=np.int8)
        out[f >= 0.5] = 1
        out[f <= 1e-6] = 0
        return out

    def change_labels(self, level: Level) -> np.ndarray:
        mapped = self._mean_up(self._array("burn_mapped")[..., None], level)[:, 0]
        f1, f2 = self.fractions(1, level), self.fractions(2, level)
        same_cover = W.land_cover(f1) == W.land_cover(f2)
        out = np.full(mapped.shape, -1, dtype=np.int8)
        out[(mapped <= 1e-6) & same_cover] = 0
        out[mapped >= 0.5] = 1
        return out

    def text_query(self, cls: str) -> np.ndarray:
        return np.asarray(self._text[cls], dtype=np.float32)

    def species(self) -> tuple[str, ...]:
        return tuple(self._records)

    def native_to_served(self, cells: np.ndarray) -> np.ndarray:
        native = self._native
        rows, cols = native.row_col(np.asarray(cells))
        f = self.cfg.coarse_factor
        return (rows // f) * (native.width // f) + cols // f

    def presence_cells(self, species: str, level: Level) -> np.ndarray:
        cells = self._records[species]
        return np.unique(cells if level == "native" else self.native_to_served(cells))

    def group_record_cells(self, species: str, level: Level) -> np.ndarray:
        cells = self._groups[self._species_group[species]]
        return cells if level == "native" else self.native_to_served(cells)

    def truth_intensity(self, species: str, level: Level) -> np.ndarray | None:
        return self._mean_up(self._array(f"truth_{species}")[..., None], level)[:, 0]
