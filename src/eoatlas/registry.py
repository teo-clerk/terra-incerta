"""The layer registry (doc 08 §4): every layer is declared once, and the UI renders nothing undeclared.

Rules enforced by the schema, not by convention:

- every layer states its origin, kind, producer, licence, attribution and data date (R1);
- an ``own-model`` layer must point at a generated trust panel (R2);
- a ``forecast`` layer must carry its issue and valid times (doc 03 §5);
- a layer whose data date is older than its refresh interval is **stale**, and is shown as stale (the browser
  recomputes this on the visitor's date: a build-time flag would freeze);
- a ``live`` layer (a service updated continuously, like OpenStreetMap) has no data date to age;
- a ``daily`` layer (yesterday's imagery) has a ``{date}`` in its tile URL that the browser fills, so it carries
  no fixed data date; every other layer must state one;
- ``lighting`` restricts a layer to the sunlit or the night side of the globe (city lights), and
  ``min_view_km`` fades a coarse layer out as the camera comes closer than that height;
- a ``sensitive`` layer is routed through the sensitive-species policy (doc 02 §7, R4);
- ``made_by`` names fleet satellites only, so every link to a satellite card resolves;
- an observation or retrieval states its ``resolution_m``, and an overlay carries a legend (a GIBS colormap,
  fetched by ``eoatlas-legends``, or a class table), since colour without a key is not information;
- a layer whose producer also serves it to account holders says so in ``with_key``: the address a site built with a key
  asks instead, and the caveat that is true then. The key itself is never in the registry;
- a ``wms`` source asks for each tile by its Web Mercator bounding box (Cesium fills the four projected corners);
- unknown keys are an error.

``eoatlas-registry`` validates ``configs/layers.yaml`` and compiles it to ``web/public/data/layers.json``.
"""

from __future__ import annotations

import argparse
import json
import logging
from datetime import UTC, date, datetime
from itertools import pairwise
from pathlib import Path
from typing import Literal

import yaml
from pydantic import BaseModel, ConfigDict, Field, HttpUrl, field_validator, model_validator

from eoatlas.orbits.fleet import BY_NORAD

Origin = Literal["official", "own-model", "forecast"]
Kind = Literal["observation", "retrieval", "forecast", "model", "reference"]
Lighting = Literal["any", "day", "night"]
#: The role a layer plays on the globe: the picture underneath (base), something read on top of it (overlay),
#: names and borders (map), or the lights shown on the night side (night).
Category = Literal["base", "overlay", "map", "night"]
DATE_TOKEN = "{date}"
#: A sub-daily source's url takes the frame's time ("2026-11-22T13:00:00Z") where it says {time}.
TIME_TOKEN = "{time}"
#: Frames are whole steps from midnight UTC, so a step must divide a day.
SUBDAILY_STEPS = (10, 15, 30)
#: Sources whose tile pictures the globe can clip to a lon_band (web/src/globe/cesium.ts, imageryLayerFor).
CLIPPABLE = ("xyz", "wmts-kvp", "wms")
ID_PATTERN = r"^[a-z0-9_]+$"
BBOX_TOKENS = ("{westProjected}", "{southProjected}", "{eastProjected}", "{northProjected}")
#: Where a site's key goes in a ``with_key`` address (web/src/layers/arcgis.ts fills it in).
KEY_TOKEN = "{key}"
log = logging.getLogger("eoatlas.registry")


class TileSource(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    type: Literal["xyz", "wmts-kvp", "wms", "tms-bundled", "geojson", "none"]
    url: str | None = None
    max_zoom: int = Field(18, ge=0, le=22)
    min_zoom: int = Field(0, ge=0, le=22)
    tile_size: int = 256
    temporal: Literal["static", "daily", "subdaily"] = "static"
    lag_days: int = Field(1, ge=0, le=30)
    #: A sub-daily source: minutes between frames, how long after its time a frame is published, and past what age
    #: a frame no longer stands for the clock's time (web/src/layers/frames.ts applies them).
    step_minutes: int | None = None
    lag_minutes: int | None = Field(None, ge=0, le=1440)
    max_age_minutes: int | None = Field(None, ge=10, le=2880)
    #: Drawn only between these longitudes (west, east), never across 180°: a geostationary disc where its satellite
    #: is the nearest of those drawn together, so no disc's slanted edge covers another's straight-down view.
    lon_band: tuple[float, float] | None = None

    @model_validator(mode="after")
    def _url(self) -> TileSource:
        if self.type not in ("none", "tms-bundled") and not self.url:
            raise ValueError(f"a {self.type} source needs a url")
        has_token = bool(self.url) and DATE_TOKEN in (self.url or "")
        if (self.temporal == "daily") != has_token:
            raise ValueError(f"a daily source has a {DATE_TOKEN} in its url, and only a daily source has one")
        has_time = bool(self.url) and TIME_TOKEN in (self.url or "")
        if (self.temporal == "subdaily") != has_time:
            raise ValueError(f"a subdaily source has a {TIME_TOKEN} in its url, and only a subdaily source has one")
        frame_rule = (self.step_minutes, self.lag_minutes, self.max_age_minutes)
        if self.temporal == "subdaily" and (self.step_minutes not in SUBDAILY_STEPS or None in frame_rule):
            raise ValueError(f"a subdaily source states step_minutes (one of {SUBDAILY_STEPS}), lag_minutes and max_age_minutes")
        if self.temporal != "subdaily" and frame_rule != (None, None, None):
            raise ValueError("only a subdaily source has step_minutes, lag_minutes and max_age_minutes")
        if self.lon_band is not None and not -180 <= self.lon_band[0] < self.lon_band[1] <= 180:
            raise ValueError("a lon_band runs west to east between -180 and 180, never across 180°")
        if self.lon_band is not None and self.type not in CLIPPABLE:
            raise ValueError(f"a lon_band clips tile pictures ({', '.join(CLIPPABLE)}), not a {self.type} source")
        if self.url and self.url.startswith("http://"):
            raise ValueError("tile URLs must be https (mixed content is blocked, and OSMF forbids plain http)")
        if self.url and KEY_TOKEN in self.url:
            raise ValueError(f"only a with_key address takes a {KEY_TOKEN}")
        if self.type == "wms" and not all(t in (self.url or "") for t in BBOX_TOKENS):
            raise ValueError(f"a wms url asks for the tile's projected bounding box: {', '.join(BBOX_TOKENS)}")
        return self


class KeyedSource(BaseModel):
    """The same tiles asked with an account's key, for a site built with one, and the layer's caveat for that case."""

    model_config = ConfigDict(extra="forbid", frozen=True)
    url: str = Field(pattern=r"^https://")
    caveat: str = Field(min_length=1)

    @model_validator(mode="after")
    def _key(self) -> KeyedSource:
        if self.url.count(KEY_TOKEN) != 1:
            raise ValueError(f"a with_key address says where the key goes: one {KEY_TOKEN}")
        return self


class LegendClass(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    colour: str = Field(pattern=r"^#[0-9a-f]{6}$")
    label: str = Field(min_length=1)


class Legend(BaseModel):
    """How to read a layer: a GIBS colormap by name, or a table of classes. ``gaps`` says what a transparent pixel
    means for this layer (cloud, night, open water…), so a readout can abstain with the reason."""

    model_config = ConfigDict(extra="forbid", frozen=True)
    type: Literal["colormap", "classes"]
    colormap: str | None = Field(None, pattern=r"^[A-Za-z0-9_]+$")
    classes: tuple[LegendClass, ...] = ()
    gaps: str | None = None
    #: The swatches are typical colours of a natural image (false colour), not a palette: no pixel is read with them.
    typical: bool = False

    @model_validator(mode="after")
    def _one(self) -> Legend:
        if (self.type == "colormap") != bool(self.colormap):
            raise ValueError("a colormap legend names its colormap, and only it does")
        if (self.type == "classes") != bool(self.classes):
            raise ValueError("a classes legend lists its classes, and only it does")
        if self.typical and self.type != "classes":
            raise ValueError("only a classes legend can show typical colours")
        return self


class Layer(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    id: str = Field(pattern=ID_PATTERN)
    title: str
    origin: Origin
    kind: Kind
    category: Category
    producer: str
    licence: str
    attribution: str
    data_date: date | None = None
    refresh_interval_days: int | None = Field(None, ge=1)
    description: str
    tiles: TileSource
    #: Asked instead of ``tiles.url`` by a site built with the producer's key (web/src/layers/arcgis.ts).
    with_key: KeyedSource | None = None
    legend: Legend | None = None
    #: Fleet satellites whose data made this layer (others, if any, are named in the description).
    made_by: tuple[int, ...] = ()
    resolution_m: float | None = Field(None, gt=0)
    sensitive: bool = False
    trust_panel: str | None = None
    issue_time: datetime | None = None
    valid_time: datetime | None = None
    default_on: bool = False
    live: bool = False
    lighting: Lighting = "any"
    min_view_km: float | None = Field(None, gt=0)
    opacity: float = Field(1.0, ge=0.0, le=1.0)
    licence_url: HttpUrl | None = None
    caveat: str | None = None
    #: Drawn as part of another layer (one satellite's disc of a picture three satellites make between them):
    #: switched, faded and keyed with that whole, and not listed on its own.
    part_of: str | None = Field(None, pattern=ID_PATTERN)
    #: Its tiles come from a host the page contacts for nothing else (a new host, fusion rule 3): the browser asks it
    #: only after the visitor turns this layer on, with the host named beside the switch (as the Sentinel-2 press).
    ask_first: bool = False

    @field_validator("made_by")
    @classmethod
    def _fleet(cls, value: tuple[int, ...]) -> tuple[int, ...]:
        unknown = [n for n in value if n not in BY_NORAD]
        if unknown:
            raise ValueError(f"made_by {unknown} not in the fleet (src/eoatlas/orbits/fleet.py)")
        return value

    @model_validator(mode="after")
    def _rules(self) -> Layer:
        if self.origin == "own-model" and not self.trust_panel:
            raise ValueError(f"{self.id}: an own-model layer must point at a generated trust panel (R2)")
        if self.origin != "own-model" and self.trust_panel:
            raise ValueError(f"{self.id}: only own-model layers carry trust panels")
        if self.origin == "forecast" and (self.issue_time is None or self.valid_time is None):
            raise ValueError(f"{self.id}: a forecast must state its issue and valid times (doc 03 §5)")
        if self.origin == "forecast" and self.kind != "forecast":
            raise ValueError(f"{self.id}: a forecast-origin layer is a forecast, not a {self.kind}")
        if self.kind == "forecast" and self.origin != "forecast":
            raise ValueError(f"{self.id}: a forecast must have origin 'forecast'")
        if self.origin == "own-model" and self.kind != "model":
            raise ValueError(f"{self.id}: an own-model layer is a model output")
        if self.part_of == self.id:
            raise ValueError(f"{self.id}: a layer cannot be part of itself")
        if self.data_date is None and self.tiles.temporal == "static":
            raise ValueError(f"{self.id}: every layer except a daily or subdaily one states its data date (R1)")
        if self.live and self.refresh_interval_days is not None:
            raise ValueError(f"{self.id}: a live layer has no refresh interval; its data date is when it was checked")
        if self.kind in ("observation", "retrieval") and self.resolution_m is None:
            raise ValueError(f"{self.id}: an observation or retrieval states its resolution_m")
        if self.category == "overlay" and self.legend is None:
            raise ValueError(f"{self.id}: an overlay carries a legend")
        if self.ask_first and self.default_on:
            raise ValueError(f"{self.id}: a layer that asks a new host first is never on by default")
        if self.ask_first and self.tiles.type not in CLIPPABLE:
            raise ValueError(f"{self.id}: only tiles fetched from a host ({', '.join(CLIPPABLE)}) can ask it first")
        return self

    def is_stale(self, today: date) -> bool:
        if self.live or self.refresh_interval_days is None or self.data_date is None:
            return False
        return (today - self.data_date).days > self.refresh_interval_days


class Registry(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    layers: tuple[Layer, ...]

    @model_validator(mode="after")
    def _unique(self) -> Registry:
        ids = [layer.id for layer in self.layers]
        duplicates = sorted({i for i in ids if ids.count(i) > 1})
        if duplicates:
            raise ValueError(f"duplicate layer ids: {duplicates}")
        by_id = {layer.id: layer for layer in self.layers}
        for layer in self.layers:
            if layer.part_of is not None:
                _check_part(layer, by_id.get(layer.part_of))
        for whole in self.layers:
            group = [whole, *(layer for layer in self.layers if layer.part_of == whole.id)]
            if len(group) > 1:
                _check_bands(group)
        return self


FrameRule = tuple[str, int, int | None, int | None, int | None, date | None, int | None, bool]


def _frame_rule(layer: Layer) -> FrameRule:
    """What dates the picture: one switch shows one date or frame, so a part's must be its whole's."""
    t = layer.tiles
    return (t.temporal, t.lag_days, t.step_minutes, t.lag_minutes, t.max_age_minutes, layer.data_date,
            layer.refresh_interval_days, layer.live)


def _differs(part: Layer, whole: Layer, what: str, read) -> None:
    if read(part) != read(whole):
        raise ValueError(f"{part.id}: a part is {what} {whole.id} is ({read(part)!r}, not {read(whole)!r})")


def _check_part(part: Layer, whole: Layer | None) -> None:
    """A part is drawn under its whole's switch, key and row, so everything they show must hold for it too."""
    if whole is None:
        raise ValueError(f"{part.id}: part of {part.part_of}, which is not in the registry")
    if whole.part_of is not None:
        raise ValueError(f"{part.id}: part of {whole.id}, which is itself a part")
    if part.default_on:
        raise ValueError(f"{part.id}: a part is on only under its whole's switch")
    _differs(part, whole, "in the same category as", lambda layer: layer.category)
    _differs(part, whole, "keyed with the same legend as", lambda layer: layer.legend)
    _differs(part, whole, "dated by the same frame rule as", _frame_rule)
    _differs(part, whole, "fetched as", lambda layer: (layer.tiles.type, layer.tiles.min_zoom, layer.tiles.max_zoom, layer.tiles.tile_size))
    _differs(part, whole, "drawn as", lambda layer: (layer.opacity, layer.min_view_km, layer.lighting))
    _differs(part, whole, "asked for as", lambda layer: layer.ask_first)


def _check_bands(group: list[Layer]) -> None:
    """The discs of one picture are drawn side by side: if one has a band, every disc has one, and none overlap."""
    bands = [layer.tiles.lon_band for layer in group]
    if all(band is None for band in bands):
        return
    if any(band is None for band in bands):
        raise ValueError(f"{group[0].id}: every disc of one picture states its lon_band, or none does")
    ordered = sorted(band for band in bands if band is not None)
    for (_, east), (west, _) in pairwise(ordered):
        if west < east:
            raise ValueError(f"{group[0].id}: the discs' lon_bands overlap ({west} is west of {east})")


def load_registry(path: Path | str) -> Registry:
    raw = yaml.safe_load(Path(path).read_text(encoding="utf-8"))
    return Registry.model_validate(raw)


def compile_registry(registry: Registry, *, today: date | None = None, trust_root: Path | None = None) -> dict:
    """The JSON the browser reads, with staleness computed at build time and every trust panel present."""
    today = today or datetime.now(UTC).date()
    layers = []
    for layer in registry.layers:
        if layer.trust_panel and trust_root is not None and not (trust_root / layer.trust_panel).is_file():
            raise FileNotFoundError(f"{layer.id}: trust panel {layer.trust_panel} has not been generated")
        entry = json.loads(layer.model_dump_json())
        entry["stale"] = layer.is_stale(today)
        entry["age_days"] = (today - layer.data_date).days if layer.data_date else None
        layers.append(entry)
    return {"compiled": datetime.now(UTC).isoformat(timespec="seconds"), "layers": layers}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--registry", type=Path, default=Path("configs/layers.yaml"))
    parser.add_argument("--out", type=Path, default=Path("web/public/data/layers.json"))
    parser.add_argument("--trust-root", type=Path, default=Path("web/public"))
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    compiled = compile_registry(load_registry(args.registry), trust_root=args.trust_root)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(compiled, indent=1), encoding="utf-8")
    log.info("compiled %d layers to %s", len(compiled["layers"]), args.out)
    return 0


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
