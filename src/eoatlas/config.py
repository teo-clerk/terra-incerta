"""Arena row configurations: ``rowNN_<slug>.yaml`` extends ``base.yaml`` and overrides only what defines it.

The ``extends:`` chain, deep merge and canonical hashing are ported from floodfusion's ``config.py``
(MIT, same author). Validation is a strict pydantic model: **unknown keys are an error**, because a silently
ignored typo is a reproducibility failure.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any, Literal

import yaml
from pydantic import BaseModel, ConfigDict, Field, model_validator

_MAX_EXTENDS_DEPTH = 8

Family = Literal["floor", "siglip", "ssl4eo", "terramind", "p05", "alphaearth", "ssl4eo_annual"]


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class RetrievalConfig(_Strict):
    enabled: bool = True
    query: Literal["example", "text", "bridge"] = "example"
    k: int = Field(100, ge=1, le=200)
    exclusion: bool = True
    queries_per_class: int = Field(30, ge=1)
    bridge_combine: Literal["max", "prototype"] = "max"
    bridge_seeds: int = Field(20, ge=1)


class HabitatConfig(_Strict):
    enabled: bool = True
    background: Literal["target_group", "uniform"] = "target_group"
    split: Literal["block", "random"] = "block"
    n_background: int = Field(10_000, ge=100)
    seeds: tuple[int, ...] = (0, 1, 2)


class ChangeConfig(_Strict):
    enabled: bool = True
    alpha: float = Field(0.01, gt=0, lt=1)


class EvaluationConfig(_Strict):
    n_boot: int = Field(1000, ge=10)
    alpha: float = Field(0.05, gt=0, lt=1)
    seed: int = 2026
    latency_queries: int = Field(200, ge=10)
    latency_warmup: int = Field(20, ge=0)


class ArenaRow(_Strict):
    name: str
    row: int = Field(ge=1, le=99)
    title: str
    question: str
    world: Literal["synthetic", "real"] = "synthetic"
    family: Family = "alphaearth"
    level: Literal["native", "served"] = "native"
    compress: Literal["none", "int8_pca16"] = "none"
    skip_reason: str | None = None
    retrieval: RetrievalConfig = RetrievalConfig()
    habitat: HabitatConfig = HabitatConfig()
    change: ChangeConfig = ChangeConfig()
    evaluation: EvaluationConfig = EvaluationConfig()

    @model_validator(mode="after")
    def _consistent(self) -> ArenaRow:
        if self.retrieval.enabled and self.retrieval.query == "text" and self.family != "siglip":
            raise ValueError("text queries exist only for the SigLIP family (doc 07 §3)")
        if self.retrieval.enabled and self.retrieval.query == "bridge" and self.family != "alphaearth":
            raise ValueError("the bridge reaches AlphaEarth through SigLIP; family must be alphaearth")
        return self


def _deep_merge(base: dict[str, Any], override: dict[str, Any]) -> dict[str, Any]:
    out = dict(base)
    for key, value in override.items():
        if isinstance(value, dict) and isinstance(out.get(key), dict):
            out[key] = _deep_merge(out[key], value)
        else:
            out[key] = value
    return out


def _read_chain(path: Path, depth: int = 0) -> dict[str, Any]:
    if depth > _MAX_EXTENDS_DEPTH:
        raise ValueError(f"extends chain deeper than {_MAX_EXTENDS_DEPTH} at {path}; cycle?")
    if not path.is_file():
        raise FileNotFoundError(f"config file not found: {path}")
    raw = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    if not isinstance(raw, dict):
        raise ValueError(f"{path}: top level must be a mapping")
    parent = raw.pop("extends", None)
    return raw if parent is None else _deep_merge(_read_chain(path.parent / str(parent), depth + 1), raw)


def resolve(path: Path | str) -> dict[str, Any]:
    """The resolved mapping a run snapshots: ``extends`` applied, nothing validated yet."""
    return _read_chain(Path(path))


def load_row(path: Path | str) -> ArenaRow:
    return ArenaRow.model_validate(resolve(path))


def config_sha256(raw: dict[str, Any]) -> str:
    """SHA-256 of the canonical JSON of a resolved mapping (sorted keys, no whitespace)."""
    canonical = json.dumps(raw, sort_keys=True, separators=(",", ":"), default=str)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()
