r"""The synthetic world: land, objects, embedding families, change, species and observers.

What is planted, so that the Arena can be checked against it:

- **Autocorrelation**: environment fields are Gaussian random fields of length ``env_sigma_cells``; the
  correlogram must find a block size of a few times that, not a number chosen by hand.
- **Mixed pixels**: objects have continuous outlines, so cells are mixed at their edges (doc 05 §6), and
  greenhouses are smaller than a served (coarse) cell, so they vanish there (doc 01 §6, row 10).
- **Two vineyard modes**: northern and southern vineyards are near-orthogonal in the annual space and alike
  in the single-scene RGB space, so the text bridge reaches only the mode its seeds came from (doc 07 §3).
- **Season**: single-scene families see vegetated land partly as bare soil, tile by tile; annual families
  have integrated that out (doc 01 §2). Row 8 averages twelve scenes of an open family.
- **Observer effort**: records are drawn from :math:`\lambda(x)b(x)` with effort high near roads, towns and
  (for birders) wetlands; each taxonomic group shares its observers (doc 02 §4).
- **A niche the embeddings cannot see**: one species depends on night-time temperature, which no embedding
  family observes and the environmental baseline does (doc 02 §5).
- **Fires**: burns between the two years; those above the mapped minimum size are labelled, smaller ones are
  real change missing from the labels (doc 06 §6).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Final

import numpy as np
from scipy.ndimage import gaussian_filter, sobel

from eoatlas.embeddings import l2_normalise

BASE: Final = ("forest", "cropland", "grassland", "urban", "water", "wetland", "bare")
OBJECTS: Final = ("solar_farm", "quarry", "airport", "greenhouse", "vineyard_n", "vineyard_s", "golf_course", "orchard")
MATERIALS: Final = (*BASE, *OBJECTS, "burnt")
M = {name: i for i, name in enumerate(MATERIALS)}
VEGETATED: Final = ("cropland", "grassland", "vineyard_n", "vineyard_s", "orchard", "golf_course")

#: Retrieval classes and the materials whose summed fraction defines each (doc 05 §6 label rule).
CLASSES: Final[dict[str, tuple[str, ...]]] = {
    "forest": ("forest",), "cropland": ("cropland",), "urban": ("urban",), "wetland": ("wetland",),
    "solar_farm": ("solar_farm",), "quarry": ("quarry",), "airport": ("airport",), "greenhouse": ("greenhouse",),
    "vineyard": ("vineyard_n", "vineyard_s"), "golf_course": ("golf_course",), "orchard": ("orchard",),
}
#: The material a text query for each class describes (the canonical, northern vineyard).
TEXT_MATERIAL: Final = {c: mats[0] for c, mats in CLASSES.items()}

ENV: Final = ("elevation", "moisture", "temperature", "soil", "night_temp", "roads", "urban_field")
E = {name: i for i, name in enumerate(ENV)}


@dataclass(frozen=True)
class FamilySpec:
    """How one embedding family sees the world (all numbers are planted, not measured)."""

    name: str
    sees: tuple[str, ...]
    env_gain: float
    noise: float
    season: float
    months_averaged: int = 1
    rgb_like: bool = False


FAMILIES: Final = {
    # Annual and multi-source: no season, least noise, sees the climate and terrain fields.
    "alphaearth": FamilySpec("alphaearth", ("elevation", "moisture", "temperature", "soil"), 0.40, 0.30, 0.0),
    # One Sentinel-2 scene each, tile by tile: season and noise; RGB-only SigLIP confuses look-alikes.
    "siglip": FamilySpec("siglip", ("moisture",), 0.10, 0.70, 0.9, rgb_like=True),
    "ssl4eo": FamilySpec("ssl4eo", ("moisture", "soil"), 0.20, 0.60, 0.9),
    "terramind": FamilySpec("terramind", ("elevation", "moisture", "soil"), 0.30, 0.55, 0.6),
    # Row 8: row 4's encoder over twelve monthly scenes, averaged (season and noise integrated out).
    "ssl4eo_annual": FamilySpec("ssl4eo_annual", ("moisture", "soil"), 0.20, 0.60, 0.9, months_averaged=12),
}


@dataclass(frozen=True)
class Species:
    key: str
    group: str
    env: dict[str, float]
    materials: dict[str, float]
    n_records: int = 700
    sensitive: bool = False


SPECIES: Final = (
    Species("forest_carnivore", "mammals", {"elevation": 0.8}, {"forest": 1.6, "urban": -2.0}, sensitive=True),
    Species("wetland_heron", "birds", {"moisture": 0.8}, {"wetland": 2.5, "water": 0.8, "urban": -1.0}),
    Species("meadow_orchid", "plants", {"soil": 0.8, "temperature": 0.4}, {"grassland": 1.5, "urban": -1.5}),
    Species("night_moth", "insects", {"night_temp": 1.6}, {"forest": 0.3}),
    Species("rock_lizard", "reptiles", {"temperature": 1.0}, {"bare": 1.5, "quarry": 1.0}),
)
GROUP_EFFORT: Final = {  # log observer effort per group: roads and towns for all; wetlands for birders
    "mammals": {"roads": 1.1, "urban_field": 0.6}, "plants": {"roads": 1.1, "urban_field": 0.6},
    "insects": {"roads": 1.1, "urban_field": 0.6}, "reptiles": {"roads": 1.1, "urban_field": 0.6},
    "birds": {"roads": 0.8, "wetland_near": 0.8},
}


@dataclass(frozen=True)
class WorldConfig:
    size: int = 384
    cell_m: float = 250.0
    coarse_factor: int = 4
    env_sigma_cells: float = 10.0
    seed: int = 2026
    dim: int = 64
    burn_min_cells: float = 4.8  # 30 ha at 250 m cells: the mapped-fire minimum of the EFFIS analogue
    group_records: int = 9000
    group_size: int = 15


@dataclass
class World:
    cfg: WorldConfig
    env: np.ndarray                    # (H, W, len(ENV)) standardised fields
    fractions: dict[int, np.ndarray]   # year -> (H, W, len(MATERIALS)) area fractions
    burn_mapped: np.ndarray            # (H, W) fraction of each cell inside a mapped burn perimeter
    embeddings: dict[tuple[str, int], np.ndarray] = field(default_factory=dict)   # (family, year) -> (H, W, d)
    floor: dict[int, np.ndarray] = field(default_factory=dict)                     # year -> (H, W, 18)
    text: dict[str, np.ndarray] = field(default_factory=dict)                      # class -> siglip unit vector
    records: dict[str, np.ndarray] = field(default_factory=dict)                   # species -> unique cell ids
    group_records: dict[str, np.ndarray] = field(default_factory=dict)             # group -> cell ids
    intensity: dict[str, np.ndarray] = field(default_factory=dict)                 # species -> (H, W) true λ


# ---------------------------------------------------------------------------------- land


def _grf(rng: np.random.Generator, size: int, sigma: float) -> np.ndarray:
    field_ = gaussian_filter(rng.standard_normal((size, size)), sigma, mode="reflect")
    return (field_ - field_.mean()) / field_.std()


def _environment(cfg: WorldConfig, rng: np.random.Generator) -> np.ndarray:
    s, sig = cfg.size, cfg.env_sigma_cells
    elevation, moisture = _grf(rng, s, sig * 1.5), _grf(rng, s, sig)
    temperature = -0.7 * elevation + 0.7 * _grf(rng, s, sig * 2)
    soil, night = _grf(rng, s, sig), _grf(rng, s, sig * 1.2)
    roads = -0.6 * elevation + 0.8 * _grf(rng, s, sig * 0.6)
    urban = _grf(rng, s, sig * 0.8)
    fields = [elevation, moisture, temperature, soil, night, roads, urban]
    return np.stack([(f - f.mean()) / f.std() for f in fields], axis=-1)


def _base_cover(env: np.ndarray) -> np.ndarray:
    el, mo, ur = env[..., E["elevation"]], env[..., E["moisture"]], env[..., E["urban_field"]]
    cover = np.full(el.shape, M["grassland"])
    cover[el < -0.2] = M["cropland"]
    cover[el > 0.3] = M["forest"]
    cover[el > 1.9] = M["bare"]
    cover[(ur > 1.5) & (el < 0.6)] = M["urban"]
    cover[(mo > 1.25) & (el < 0.2)] = M["wetland"]
    cover[mo > 1.9] = M["water"]
    return cover


def _paint(frac: np.ndarray, material: int, centre: tuple[float, float], half: tuple[float, float],
           ellipse: bool = False, oversample: int = 4, instance: np.ndarray | None = None, obj_id: int = -1) -> None:
    """Add an object's area fraction to ``frac[..., material]`` with sub-cell accuracy (in place, local)."""
    h, w = frac.shape[:2]
    cy, cx = centre
    hy, hx = half
    r0, r1 = max(int(np.floor(cy - hy)), 0), min(int(np.ceil(cy + hy)), h)
    c0, c1 = max(int(np.floor(cx - hx)), 0), min(int(np.ceil(cx + hx)), w)
    if r0 >= r1 or c0 >= c1:
        return
    offs = (np.arange(oversample) + 0.5) / oversample
    yy = (np.arange(r0, r1)[:, None] + offs[None, :]).reshape(-1)
    xx = (np.arange(c0, c1)[:, None] + offs[None, :]).reshape(-1)
    dy, dx = (yy[:, None] - cy) / hy, (xx[None, :] - cx) / hx
    inside = (dy**2 + dx**2 <= 1.0) if ellipse else ((np.abs(dy) <= 1.0) & (np.abs(dx) <= 1.0))
    cover = inside.reshape(r1 - r0, oversample, c1 - c0, oversample).mean(axis=(1, 3))
    frac[r0:r1, c0:c1, material] = np.minimum(1.0, frac[r0:r1, c0:c1, material] + cover)
    if instance is not None:
        region = instance[r0:r1, c0:c1]
        region[cover > 0.3] = obj_id


def _place(rng, frac, cover, material, n, side, allowed, rows=None, aspect=(1.0, 1.0), instance=None, counter=None):
    """Place ``n`` rectangular objects of side ``side`` (cells, uniform range) on allowed base cover.

    With ``instance`` and ``counter`` (a one-element list), each object gets its own id: real objects carry an
    instance signature (a panel model, a layout), which is what makes a query's own neighbours its best
    matches and the exclusion radius necessary (MILESTONES P8-M1 comprehension question).
    """
    h = frac.shape[0]
    cand = np.argwhere(np.isin(cover, [M[a] for a in allowed]))
    if rows is not None:
        cand = cand[(cand[:, 0] >= rows[0] * h) & (cand[:, 0] < rows[1] * h)]
    for idx in rng.choice(len(cand), size=min(n, len(cand)), replace=False):
        cy, cx = cand[idx] + rng.uniform(0, 1, 2)
        half = rng.uniform(*side) / 2
        obj_id = -1
        if counter is not None:
            obj_id = counter[0]
            counter[0] += 1
        _paint(frac, M[material], (cy, cx), (half * aspect[0], half * aspect[1]), instance=instance, obj_id=obj_id)


def _fractions_year1(cfg: WorldConfig, env: np.ndarray, rng: np.random.Generator,
                     instance: np.ndarray, counter: list[int]) -> np.ndarray:
    cover = _base_cover(env)
    s = cfg.size
    objects = np.zeros((s, s, len(MATERIALS)), dtype=np.float64)
    kw = {"instance": instance, "counter": counter}
    _place(rng, objects, cover, "solar_farm", 50, (4, 10), ("cropland", "grassland"), **kw)
    _place(rng, objects, cover, "quarry", 30, (3, 7), ("forest", "bare", "grassland"), **kw)
    _place(rng, objects, cover, "airport", 6, (3, 4), ("cropland",), aspect=(1.0, 3.5), **kw)
    _place(rng, objects, cover, "greenhouse", 420, (0.6, 1.6), ("cropland",), **kw)
    _place(rng, objects, cover, "vineyard_n", 70, (3, 6), ("cropland", "grassland"), rows=(0.0, 0.5), **kw)
    _place(rng, objects, cover, "vineyard_s", 70, (3, 6), ("cropland", "grassland"), rows=(0.5, 1.0), **kw)
    _place(rng, objects, cover, "golf_course", 25, (3, 5), ("grassland", "cropland"), **kw)
    _place(rng, objects, cover, "orchard", 80, (2, 4), ("cropland",), **kw)
    total = objects.sum(axis=-1, keepdims=True)
    objects = np.where(total > 1.0, objects / np.maximum(total, 1e-12), objects)
    remaining = 1.0 - objects.sum(axis=-1)
    frac = objects
    np.put_along_axis(frac, cover[..., None], (remaining + np.take_along_axis(frac, cover[..., None], -1)[..., 0])[..., None], -1)
    return frac


def _burns(cfg: WorldConfig, frac1: np.ndarray, rng: np.random.Generator,
           instance: np.ndarray, counter: list[int]) -> tuple[np.ndarray, np.ndarray]:
    """Year-2 fractions with fires and new solar farms; and the mapped-burn fraction per cell."""
    s = cfg.size
    burn = np.zeros((s, s, 1))
    mapped = np.zeros((s, s, 1))
    burnable = np.argwhere((frac1[..., M["forest"]] + frac1[..., M["grassland"]]) > 0.8)
    for idx in rng.choice(len(burnable), size=70, replace=False):
        cy, cx = burnable[idx] + rng.uniform(0, 1, 2)
        area_cells = float(np.exp(rng.uniform(np.log(1.0), np.log(400.0))))  # heavy-tailed fire sizes
        ry = np.sqrt(area_cells / np.pi) * rng.uniform(0.7, 1.4)
        rx = area_cells / (np.pi * ry)
        target = mapped if area_cells >= cfg.burn_min_cells else None
        _paint(burn, 0, (cy, cx), (ry, rx), ellipse=True)
        if target is not None:
            _paint(mapped, 0, (cy, cx), (ry, rx), ellipse=True)
    b = burn[..., 0]
    frac2 = frac1.copy()
    for mat in ("forest", "grassland", "cropland"):
        moved = frac2[..., M[mat]] * b
        frac2[..., M[mat]] -= moved
        frac2[..., M["burnt"]] += moved
    # Non-fire change: new solar farms on cropland (real change, never a fire label, never stable).
    cover = np.argmax(frac1, axis=-1)
    extra = np.zeros_like(frac2)
    _place(rng, extra, cover, "solar_farm", 15, (4, 8), ("cropland",), instance=instance, counter=counter)
    new = extra[..., M["solar_farm"]]
    frac2 *= (1.0 - new)[..., None]
    frac2[..., M["solar_farm"]] += new
    return frac2, mapped[..., 0]


def land_cover(frac: np.ndarray) -> np.ndarray:
    """The land-cover analogue: dominant material with fire scars ignored (land-cover products lag fires)."""
    no_burn = frac.copy()
    no_burn[..., M["burnt"]] = -1.0
    return np.argmax(no_burn, axis=-1)


# ---------------------------------------------------------------------------------- embeddings


#: How far a learned embedding still confuses an object with its spectral look-alike (less than raw bands do).
EMBEDDING_LOOKALIKE: Final = 0.55


def _prototypes(spec: FamilySpec, dim: int, rng: np.random.Generator) -> np.ndarray:
    proto = l2_normalise(rng.standard_normal((len(MATERIALS), dim)))
    for mat, (like, _) in SPECTRAL_LOOKALIKE.items():
        if mat in OBJECTS:
            proto[M[mat]] = l2_normalise(EMBEDDING_LOOKALIKE * proto[M[like]] + proto[M[mat]])
    north = proto[M["vineyard_n"]]
    if spec.rgb_like:  # RGB: southern vineyards look like northern ones; wetland looks like grassland
        proto[M["vineyard_s"]] = l2_normalise(0.85 * north + 0.53 * l2_normalise(rng.standard_normal(dim)))
        proto[M["wetland"]] = l2_normalise(0.8 * proto[M["grassland"]] + 0.6 * proto[M["wetland"]])
    else:  # multispectral/annual: the two vineyard modes are near-orthogonal (c ≈ 0.1)
        proto[M["vineyard_s"]] = l2_normalise(0.1 * north + 0.995 * proto[M["vineyard_s"]])
    return proto


def _season_weights(cfg: WorldConfig, amp: float, rng: np.random.Generator, tile: int = 32) -> np.ndarray:
    """Per-tile scene season: the fraction of vegetated cover that looks like bare soil in that scene."""
    n = cfg.size // tile
    tiles = rng.uniform(0.0, amp, size=(n, n))
    return np.kron(tiles, np.ones((tile, tile)))


INSTANCE_STRENGTH: Final = 1.0
OBJECT_IDX: Final = [M[k] for k in OBJECTS]


def _embed_scene(cfg, spec, proto, env_proj, frac, env, season_w, rng, inst=None, inst_vec=None) -> np.ndarray:
    h, w = frac.shape[:2]
    f32 = np.float32
    flat = frac.reshape(h * w, -1).astype(f32)  # 2-D float32 so the products go through BLAS
    seen = env.reshape(h * w, -1)[:, [E[k] for k in spec.sees]].astype(f32)
    veg = [M[k] for k in VEGETATED]
    sw = season_w.reshape(h * w, 1).astype(f32)
    veg_flat = flat[:, veg]
    proto32 = proto.astype(f32)
    mat = flat @ proto32                                   # in-place from here: memory is the bottleneck
    mat -= sw * (veg_flat @ proto32[veg])
    mat += (sw * veg_flat.sum(axis=1, keepdims=True)) * proto32[M["bare"]]
    mat += seen @ env_proj.astype(f32)
    if inst is not None:
        ids = inst.reshape(-1)
        has = ids >= 0
        obj_cover = flat[has][:, OBJECT_IDX].sum(axis=1, keepdims=True)
        mat[has] += f32(INSTANCE_STRENGTH) * obj_cover * inst_vec[ids[has]].astype(f32)
    mat += rng.standard_normal(mat.shape, dtype=f32) * f32(spec.noise / np.sqrt(cfg.dim))
    return mat.reshape(h, w, -1)


def embed_family(cfg: WorldConfig, spec: FamilySpec, frac: np.ndarray, env: np.ndarray,
                 proto: np.ndarray, env_proj: np.ndarray, rng: np.random.Generator,
                 inst: np.ndarray | None = None, inst_vec: np.ndarray | None = None) -> np.ndarray:
    """``(H, W, d)`` unit embeddings of one family for one year."""
    if spec.months_averaged == 1:
        weights = _season_weights(cfg, spec.season, rng) if spec.season > 0 else np.zeros(frac.shape[:2])
        return l2_normalise(_embed_scene(cfg, spec, proto, env_proj, frac, env, weights, rng, inst, inst_vec)).astype(np.float32)
    acc = np.zeros((*frac.shape[:2], cfg.dim))
    for month in range(spec.months_averaged):  # a year of clear scenes, each embedded, then averaged
        phase = 0.5 * (1 + np.cos(2 * np.pi * month / spec.months_averaged))
        weights = np.full(frac.shape[:2], spec.season * phase)
        acc += l2_normalise(_embed_scene(cfg, spec, proto, env_proj, frac, env, weights, rng, inst, inst_vec))
    return l2_normalise(acc).astype(np.float32)


#: Objects are spectrally close to a base cover: raw band medians cannot see texture or layout, which is
#: exactly what a learned embedding adds (a solar farm's spectrum is mostly a roof's).
SPECTRAL_LOOKALIKE: Final = {"solar_farm": ("urban", 0.8), "quarry": ("bare", 0.85), "airport": ("urban", 0.85),
                             "greenhouse": ("urban", 0.6), "vineyard_n": ("cropland", 0.85),
                             "vineyard_s": ("cropland", 0.85), "golf_course": ("grassland", 0.9),
                             "orchard": ("forest", 0.6), "wetland": ("grassland", 0.5)}


def spectral_reflectance(rng: np.random.Generator) -> np.ndarray:
    """Twelve-band reflectance per material, objects mixed towards their base-cover look-alike."""
    refl = rng.uniform(0.02, 0.6, size=(len(MATERIALS), 12))
    for mat, (like, w) in SPECTRAL_LOOKALIKE.items():
        refl[M[mat]] = w * refl[M[like]] + (1 - w) * refl[M[mat]]
    return refl


def floor_features(frac: np.ndarray, env: np.ndarray, reflectance: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    """Eighteen non-learned features: twelve band medians and NDVI/NDWI 10th, 50th and 90th percentiles.

    Illumination and soil moisture modulate every band (topography, wetness), as they do in real medians.
    """
    shape = (*frac.shape[:2], reflectance.shape[1])
    brightness = 1.0 + 0.25 * env[..., E["elevation"]][..., None] * rng.normal(0, 1, shape[:2])[..., None]
    wetness = 0.05 * env[..., E["moisture"]][..., None]
    bands = (frac @ reflectance) * brightness - wetness + rng.normal(0, 0.06, shape)
    veg = frac[..., [M[k] for k in (*VEGETATED, "forest")]].sum(axis=-1)
    wet = frac[..., M["water"]] + frac[..., M["wetland"]] + 0.1 * env[..., E["moisture"]]
    burnt = frac[..., M["burnt"]]
    ndvi_season = [0.4, 0.75, 1.0]
    ndvi = [veg * q - 0.6 * burnt + rng.normal(0, 0.04, veg.shape) for q in ndvi_season]
    ndwi = [wet * q + rng.normal(0, 0.04, wet.shape) for q in (0.7, 0.85, 1.0)]
    return np.concatenate([bands, np.stack(ndvi + ndwi, axis=-1)], axis=-1).astype(np.float32)


# ---------------------------------------------------------------------------------- species


def _near(mask: np.ndarray, sigma: float) -> np.ndarray:
    smooth = gaussian_filter(mask.astype(np.float64), sigma)
    return (smooth - smooth.mean()) / (smooth.std() + 1e-12)


def _intensity(env_w: dict[str, float], mat_w: dict[str, float], env: np.ndarray, frac: np.ndarray) -> np.ndarray:
    eta = np.zeros(env.shape[:2])
    for k, v in env_w.items():
        eta += v * env[..., E[k]]
    for k, v in mat_w.items():
        eta += v * frac[..., M[k]]
    return np.exp(eta - eta.max())


def _sample_cells(rng, weight: np.ndarray, n: int) -> np.ndarray:
    p = weight.ravel() / weight.sum()
    return rng.choice(p.size, size=n, replace=True, p=p)


def _species(cfg: WorldConfig, world: World, rng: np.random.Generator) -> None:
    env, frac = world.env, world.fractions[1]
    wetland_near = _near(frac[..., M["wetland"]] > 0.5, 6.0)
    effort_fields = {**{k: env[..., E[k]] for k in ENV}, "wetland_near": wetland_near}
    effort = {g: np.exp(sum(v * effort_fields[k] for k, v in w.items())) for g, w in GROUP_EFFORT.items()}
    group_lambda = {g: np.zeros(env.shape[:2]) for g in GROUP_EFFORT}
    for sp in SPECIES:
        lam = _intensity(sp.env, sp.materials, env, frac)
        world.intensity[sp.key] = lam
        cells = _sample_cells(rng, lam * effort[sp.group], sp.n_records)
        world.records[sp.key] = np.unique(cells)
        group_lambda[sp.group] += lam / lam.sum()
    for g in GROUP_EFFORT:  # the rest of each group: random niches over the same fields
        for _ in range(cfg.group_size):
            env_w = {k: float(rng.normal(0, 0.3)) for k in ("elevation", "moisture", "temperature", "soil")}
            mat_w = {k: float(rng.normal(0, 0.4)) for k in BASE}
            lam = _intensity(env_w, mat_w, env, frac)
            group_lambda[g] += lam / lam.sum()
        world.group_records[g] = _sample_cells(rng, group_lambda[g] * effort[g], cfg.group_records)


# ---------------------------------------------------------------------------------- build


def build_world(cfg: WorldConfig = WorldConfig(), families: tuple[str, ...] = tuple(FAMILIES)) -> World:
    """Build the whole planted-truth world deterministically from ``cfg.seed``."""
    root = np.random.default_rng(cfg.seed)
    seeds = root.integers(0, 2**31, size=8)
    rng_env, rng_land, rng_burn, _rng_proto, rng_emb, rng_sp, rng_floor, rng_text = (np.random.default_rng(s) for s in seeds)
    env = _environment(cfg, rng_env)
    counter = [0]
    inst1 = np.full((cfg.size, cfg.size), -1, dtype=np.int64)
    frac1 = _fractions_year1(cfg, env, rng_land, inst1, counter)
    inst2 = inst1.copy()
    frac2, mapped = _burns(cfg, frac1, rng_burn, inst2, counter)
    instances = {1: inst1, 2: inst2}
    world = World(cfg, env, {1: frac1, 2: frac2}, mapped)
    for name in families:
        spec = FAMILIES[name]
        base_name = "ssl4eo" if name == "ssl4eo_annual" else name  # row 8 is row 4's encoder, averaged
        proto_rng = np.random.default_rng(int(seeds[3]) + sum(map(ord, base_name)))
        proto = _prototypes(FAMILIES[base_name], cfg.dim, proto_rng)
        # Per-component scale 1/√(k·d) so the environment term has norm ≈ env_gain against a material norm of 1.
        env_proj = proto_rng.standard_normal((len(spec.sees), cfg.dim)) * (spec.env_gain / np.sqrt(len(spec.sees) * cfg.dim))
        inst_vec = l2_normalise(proto_rng.standard_normal((max(counter[0], 1), cfg.dim)))
        for year in (1, 2):
            world.embeddings[(name, year)] = embed_family(cfg, spec, world.fractions[year], env, proto, env_proj,
                                                          rng_emb, instances[year], inst_vec)
        if name == "siglip":
            for cls, mat in TEXT_MATERIAL.items():
                world.text[cls] = l2_normalise(proto[M[mat]] + rng_text.normal(0, 0.3 / np.sqrt(cfg.dim), cfg.dim))
    reflectance = spectral_reflectance(rng_floor)
    for year in (1, 2):
        world.floor[year] = floor_features(world.fractions[year], env, reflectance, rng_floor)
    _species(cfg, world, rng_sp)
    return world


def slope(env: np.ndarray) -> np.ndarray:
    el = env[..., E["elevation"]]
    return np.hypot(sobel(el, axis=0), sobel(el, axis=1))
