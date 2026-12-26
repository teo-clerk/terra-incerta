"""The layer registry's rules, SGP4 against Vallado's verification vectors, frames and the elements job."""

import json
import re
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import numpy as np
import pytest
from pydantic import ValidationError

from eoatlas.orbits import elements as el
from eoatlas.orbits.fleet import BY_NORAD, FLEET
from eoatlas.orbits.frames import gmst_rad, julian_date, rtn_components, teme_to_ecef
from eoatlas.orbits.validate import (
    ErrorSample,
    age_limit,
    fit_error_growth,
    fit_quadratic_growth,
    parse_eof,
)
from eoatlas.registry import Layer, Registry, TileSource, compile_registry, load_registry

ROOT = Path(__file__).resolve().parents[1]

BASE = {
    "id": "x", "title": "X", "origin": "official", "kind": "observation", "producer": "P", "licence": "CC BY 4.0",
    "attribution": "A", "data_date": "2021-12-31", "description": "D", "tiles": {"type": "xyz", "url": "https://t/{z}/{x}/{y}.png"},
    "category": "base", "resolution_m": 10,
}


# ------------------------------------------------------------------ registry


def test_committed_registry_is_valid_and_complete():
    """configs/layers.yaml passes the schema, and every layer renders its four provenance fields (R1)."""
    registry = load_registry(ROOT / "configs" / "layers.yaml")
    assert len(registry.layers) >= 4
    for layer in registry.layers:
        assert layer.origin and layer.producer and layer.licence
        assert layer.data_date or layer.tiles.temporal in ("daily", "subdaily")


def test_every_tile_host_is_allowed_by_the_production_csp():
    """A host missing from vite.config.ts's CSP list would leave its layer blank in production only."""
    from urllib.parse import urlsplit

    csp_source = (ROOT / "web" / "vite.config.ts").read_text(encoding="utf-8")
    # A source is an origin, or a path under it ending in "/" (as the terrain bucket and EUMETView are scoped).
    sources = re.findall(r'"(https://[^"\s]+)"', csp_source)
    for layer in load_registry(ROOT / "configs" / "layers.yaml").layers:
        for url in filter(None, (layer.tiles.url, layer.with_key and layer.with_key.url)):
            parts = urlsplit(url)
            origin, at = f"{parts.scheme}://{parts.netloc}", f"{parts.scheme}://{parts.netloc}{parts.path}"
            allowed = any(s == origin or (s.endswith("/") and at.startswith(s)) for s in sources)
            assert allowed, f"{layer.id}: {parts.netloc}{parts.path} not in the CSP"


def test_every_host_the_page_fetches_from_is_allowed_by_the_production_csp():
    """Hosts written into code that fetches (terrain, events, Sentinel-2), or into the local modules it imports its
    endpoints from, must be in the CSP too, or they fail in production."""
    import re

    csp_source = (ROOT / "web" / "vite.config.ts").read_text(encoding="utf-8")
    source = [p for p in (ROOT / "web" / "src").rglob("*.ts") if not p.name.endswith(".test.ts")]
    calls = [p for p in source if re.search(r"\bfetch\b\s*[()]", p.read_text(encoding="utf-8"))]
    assert calls, "expected some source files that fetch"
    imported = {
        (p.parent / f"{m}.ts").resolve()
        for p in calls
        for m in re.findall(r'from "(\.{1,2}/[^"]+)"', p.read_text(encoding="utf-8"))
    }
    fetching = sorted({*calls, *(p for p in source if p.resolve() in imported)})
    assert any(p.name == "stac.ts" for p in fetching), "the Sentinel-2 endpoints should be checked"
    # A CSP source is a host ("https://h") or a path prefix ("https://h/bucket/"); either must cover the URL.
    sources = re.findall(r'"(https://[^"\s]+)"', csp_source)
    for path in fetching:
        for line in path.read_text(encoding="utf-8").splitlines():
            # A line that says "not fetched" holds an address that is shown as a link or compared with an answer
            # (street photos' licences, terms, viewers and instance names); it may never be a line that fetches.
            if "not fetched" in line:
                assert not re.search(r"\bfetch\b\s*\(", line), f"{path.name}: a line that fetches says it does not"
                continue
            # A URL that opens a string literal; links inside HTML (href="…") are shown, not fetched.
            for url in re.findall(r"""(?<!=)["'`](https://[^"'`{}\s]+)""", line):
                covered = any(url == s_ or url.startswith(s_ if s_.endswith("/") else s_ + "/") for s_ in sources)
                assert covered, f"{path.name}: {url} not covered by the CSP"


SUBDAILY_TILES = {"type": "xyz", "url": "https://t/{time}/{z}/{x}/{y}.png", "temporal": "subdaily", "step_minutes": 10, "lag_minutes": 60, "max_age_minutes": 180}


@pytest.mark.parametrize("patch, message", [
    ({"origin": "own-model", "kind": "model"}, "trust panel"),
    ({"origin": "forecast", "kind": "forecast"}, "issue and valid"),
    ({"kind": "forecast"}, "origin 'forecast'"),
    ({"surprise": 1}, "Extra inputs"),
    ({"tiles": {"type": "xyz", "url": "http://insecure/{z}/{x}/{y}.png"}}, "https"),
    ({"trust_panel": "trust/x.json"}, "only own-model"),
    ({"live": True, "refresh_interval_days": 7}, "live layer"),
    ({"data_date": None}, "data date"),
    ({"tiles": {"type": "xyz", "url": "https://t/{z}/{x}/{y}.png", "temporal": "daily"}}, "{date}"),
    ({"tiles": {"type": "xyz", "url": "https://t/{date}/{z}/{x}/{y}.png"}}, "{date}"),
    ({"data_date": None, "tiles": {**SUBDAILY_TILES, "url": "https://t/{z}/{x}/{y}.png"}}, "{time}"),
    ({"tiles": {"type": "xyz", "url": "https://t/{time}/{z}/{x}/{y}.png"}}, "{time}"),
    ({"data_date": None, "tiles": {**SUBDAILY_TILES, "step_minutes": 7}}, "step_minutes"),
    ({"data_date": None, "tiles": {**SUBDAILY_TILES, "step_minutes": None}}, "step_minutes"),
    ({"tiles": {"type": "xyz", "url": "https://t/{z}/{x}/{y}.png", "step_minutes": 10}}, "step_minutes"),
    ({"data_date": None, "tiles": {**SUBDAILY_TILES, "lag_minutes": 2000}}, "less than or equal"),
    ({"data_date": None, "tiles": {**SUBDAILY_TILES, "max_age_minutes": 5}}, "greater than or equal"),
    ({"min_view_km": 0}, "greater than 0"),
    ({"lighting": "dusk"}, "lighting"),
    ({"category": "decoration"}, "category"),
    ({"made_by": [12345]}, "not in the fleet"),
    ({"tiles": {"type": "wms", "url": "https://t/wms?BBOX={x},{y}"}}, "projected"),
    ({"legend": {"type": "colormap", "colormap": "../etc/passwd"}}, "pattern"),
    ({"legend": {"type": "classes", "classes": [{"colour": "red", "label": "Hot"}]}}, "pattern"),
    ({"kind": "observation", "resolution_m": None}, "resolution"),
    ({"category": "overlay", "legend": None}, "legend"),
])
def test_registry_rejects_invalid_layers(patch, message):
    """Doc 08 Ex. 1: the schema rejects missing trust panels, unlabelled forecasts and unknown keys."""
    with pytest.raises(ValidationError, match=message):
        Layer.model_validate({**BASE, **patch})


DAILY = {**BASE, "id": "daily", "data_date": None, "lighting": "day", "min_view_km": 700,
         "tiles": {"type": "xyz", "url": "https://t/{date}/{z}/{x}/{y}.jpg", "temporal": "daily", "lag_days": 1}}


def test_a_layer_must_say_what_role_it_plays():
    """Base imagery, an overlay, a map overlay or night lights: the drawer groups by it and the "now showing" plate
    skips map overlays, so a layer without a category would be placed by guesswork."""
    without = {k: v for k, v in BASE.items() if k != "category"}
    with pytest.raises(ValidationError, match="category"):
        Layer.model_validate(without)
    categories = {layer.category for layer in load_registry(ROOT / "configs" / "layers.yaml").layers}
    assert {"base", "map", "night"} <= categories


def test_layers_name_the_satellites_that_made_them_and_overlays_can_be_read():
    """made_by links a layer to satellite cards; an overlay without a legend would be colour without meaning."""
    registry = load_registry(ROOT / "configs" / "layers.yaml")
    by_id = {layer.id: layer for layer in registry.layers}
    assert 43013 in by_id["viirs_true_colour"].made_by and 43013 in by_id["viirs_fires"].made_by
    overlays = [layer for layer in registry.layers if layer.category == "overlay"]
    assert len(overlays) >= 7 and all(layer.legend for layer in overlays)
    assert all(layer.min_view_km is None for layer in overlays), "an overlay must not vanish when zooming in on it"
    wms = Layer.model_validate({**BASE, "tiles": {"type": "wms", "url": (
        "https://t/wms?BBOX={westProjected},{southProjected},{eastProjected},{northProjected}&TIME={date}"),
        "temporal": "daily"}, "data_date": None})
    assert wms.tiles.type == "wms"


def test_gibs_layers_ask_no_deeper_than_their_matrix_set_and_tiles_are_256_px():
    """GoogleMapsCompatible_LevelN serves zooms 0..N (deeper answers 400); the value readout assumes 256-px tiles."""
    import re

    for layer in load_registry(ROOT / "configs" / "layers.yaml").layers:
        url = layer.tiles.url or ""
        level = re.search(r"GoogleMapsCompatible_Level(\d+)", url)
        if level:
            assert layer.tiles.max_zoom == int(level.group(1)), layer.id
        assert layer.tiles.tile_size == 256, layer.id
        if layer.tiles.type == "wms":
            assert "WIDTH=256&HEIGHT=256" in url, layer.id


def test_every_colormap_legend_was_fetched():
    """The legends file holds every GIBS colormap the registry names, each with readable entries."""
    legends = json.loads((ROOT / "web" / "public" / "data" / "legends.json").read_text(encoding="utf-8"))
    for layer in load_registry(ROOT / "configs" / "layers.yaml").layers:
        if layer.legend and layer.legend.type == "colormap":
            maps = legends["colormaps"][layer.legend.colormap]["maps"]
            assert maps and all(m["entries"] for m in maps), layer.id


def test_a_daily_layer_dates_itself_and_never_goes_stale():
    """Yesterday's imagery: the browser fills {date}, so the registry carries no fixed date and no build-time age."""
    layer = Layer.model_validate(DAILY)
    assert layer.data_date is None and not layer.is_stale(date(2030, 1, 1))
    compiled = compile_registry(Registry(layers=(layer,)), today=date(2026, 11, 13))
    entry = compiled["layers"][0]
    assert entry["age_days"] is None and entry["tiles"]["temporal"] == "daily" and entry["tiles"]["lag_days"] == 1
    assert entry["lighting"] == "day" and entry["min_view_km"] == 700


def test_a_subdaily_layer_steps_with_the_clock_and_never_goes_stale():
    """Pictures every few minutes: the browser fills {time} with the frame its rule picks (web/src/layers/frames.ts),
    so the registry carries the rule, not a date."""
    layer = Layer.model_validate({**DAILY, "id": "frames", "tiles": SUBDAILY_TILES})
    assert layer.data_date is None and not layer.is_stale(date(2030, 1, 1))
    entry = compile_registry(Registry(layers=(layer,)), today=date(2026, 11, 22))["layers"][0]
    assert entry["tiles"]["temporal"] == "subdaily"
    assert (entry["tiles"]["step_minutes"], entry["tiles"]["lag_minutes"], entry["tiles"]["max_age_minutes"]) == (10, 60, 180)


CLOUDS = {**DAILY, "id": "clouds_east", "category": "overlay", "lighting": "any", "min_view_km": None,
          "legend": {"type": "colormap", "colormap": "Clean_Longwave_Infrared_Window_Band"}, "tiles": SUBDAILY_TILES}


def _parts(**patch) -> tuple[Layer, Layer]:
    return Layer.model_validate(CLOUDS), Layer.model_validate({**CLOUDS, "id": "clouds_west", "part_of": "clouds_east", **patch})


def test_a_layer_can_be_drawn_as_part_of_another():
    """Three geostationary satellites each see one disc: one switch, one key and one row draw all three."""
    whole, part = _parts()
    registry = Registry(layers=(whole, part))
    assert compile_registry(registry, today=date(2026, 11, 22))["layers"][1]["part_of"] == "clouds_east"


@pytest.mark.parametrize("patch, message", [
    ({"part_of": "nowhere"}, "not in the registry"),
    ({"category": "base"}, "same category"),
    ({"legend": {"type": "colormap", "colormap": "Other"}}, "same legend"),
    ({"tiles": {**SUBDAILY_TILES, "step_minutes": 30}}, "same frame rule"),
    ({"default_on": True}, "its whole's switch"),
    ({"opacity": 0.5}, "drawn as"),
    ({"lighting": "day"}, "drawn as"),
    ({"tiles": {**SUBDAILY_TILES, "max_zoom": 9}}, "fetched as"),
    ({"tiles": {**SUBDAILY_TILES, "tile_size": 512}}, "fetched as"),
    ({"data_date": "2026-01-01", "tiles": BASE["tiles"]}, "same frame rule"),
])
def test_a_part_must_match_its_whole(patch, message):
    whole, _ = _parts()
    with pytest.raises(ValidationError, match=message):
        Registry(layers=(whole, Layer.model_validate({**CLOUDS, "id": "clouds_west", "part_of": "clouds_east", **patch})))


@pytest.mark.parametrize("band, ok", [
    ((-106.0, 50.0), True), ((-180.0, -106.0), True), ((50.0, 180.0), True),
    ((50.0, -106.0), False), ((-200.0, 0.0), False), ((10.0, 10.0), False),
])
def test_a_source_can_be_drawn_between_two_longitudes(band, ok):
    """Each geostationary disc is drawn only where its satellite is the nearest, so no disc's slanted edge covers
    another's straight-down view; a band never crosses 180°, so it splits there instead."""
    tiles = {**SUBDAILY_TILES, "lon_band": band}
    if ok:
        assert TileSource.model_validate(tiles).lon_band == band
    else:
        with pytest.raises(ValidationError, match="lon_band"):
            TileSource.model_validate(tiles)


def test_a_new_host_is_asked_only_after_the_visitor_turns_its_layer_on():
    """A layer whose tiles come from a host the page does not otherwise contact (EUMETView) says so, is never on by
    default, and its parts are asked for with it, so no disc reaches the host by another switch."""
    layer = Layer.model_validate({**CLOUDS, "ask_first": True})
    assert compile_registry(Registry(layers=(layer,)), today=date(2026, 11, 22))["layers"][0]["ask_first"] is True
    assert Layer.model_validate(CLOUDS).ask_first is False
    with pytest.raises(ValidationError, match="never on by default"):
        Layer.model_validate({**CLOUDS, "ask_first": True, "default_on": True})
    with pytest.raises(ValidationError, match="can ask it first"):
        Layer.model_validate({**CLOUDS, "ask_first": True, "data_date": "2021-12-31", "tiles": {"type": "tms-bundled"}})
    with pytest.raises(ValidationError, match="asked for as"):
        Registry(layers=(Layer.model_validate({**CLOUDS, "ask_first": True}),
                         Layer.model_validate({**CLOUDS, "id": "clouds_west", "part_of": "clouds_east"})))


#: Hosts the site's own tiles always come from (About's privacy section names them for opening the page).
ALWAYS_ASKED = {"tiles.maps.eox.at", "wmts.terrascope.be", "tile.openstreetmap.org", "gibs.earthdata.nasa.gov"}
#: Asked without a press, but only once the camera comes close (web/src/globe/detail.ts): the one exception to fusion
#: rule 3, for the close-up detail, named in About's privacy section and never asked by the landing page
#: (web/e2e/landing.spec.ts).
ASKED_WHEN_CLOSE = {"server.arcgisonline.com"}
#: The same exception on a site built with an ArcGIS key (web/src/layers/arcgis.ts), which asks here instead.
ASKED_WITH_A_KEY = {"ibasemaps-api.arcgis.com"}


def test_every_tile_host_is_one_the_site_always_uses_or_its_layer_asks_first():
    """A row from any other host must wait for the visitor's press (fusion rule 3)."""
    for layer in load_registry(ROOT / "configs" / "layers.yaml").layers:
        if not layer.tiles.url:
            continue
        host = re.sub(r"\{[^}]+\}", "0", layer.tiles.url).split("/")[2]
        unasked = ALWAYS_ASKED | ASKED_WHEN_CLOSE
        assert host in unasked or layer.ask_first, (layer.id, host)
        assert not (host in unasked and layer.ask_first), (layer.id, host)


def test_an_address_with_a_key_is_for_the_close_up_only_and_never_holds_the_key():
    keyed = {layer.id: layer for layer in load_registry(ROOT / "configs" / "layers.yaml").layers if layer.with_key}
    assert set(keyed) == {"esri_world_imagery"}
    layer = keyed["esri_world_imagery"]
    assert layer.with_key.url.split("/")[2] in ASKED_WITH_A_KEY
    # The same picture from the same service, so its zooms, credit and date hold for both addresses.
    path = "/World_Imagery/MapServer/tile/{z}/{y}/{x}"
    assert layer.tiles.url.endswith(path) and layer.with_key.url.endswith(f"{path}?token={{key}}")
    # Each address is described by its own caveat: only one of them is asked without an account.
    assert "which this site does not use" in layer.caveat and "which this site does not use" not in layer.with_key.caveat


@pytest.mark.parametrize("patch, message", [
    ({"with_key": {"url": "https://t/{z}/{x}/{y}.png", "caveat": "C"}}, "one {key}"),
    ({"with_key": {"url": "https://t/{key}/{z}/{x}/{y}.png?token={key}", "caveat": "C"}}, "one {key}"),
    ({"with_key": {"url": "http://t/{z}/{x}/{y}.png?token={key}", "caveat": "C"}}, "pattern"),
    ({"with_key": {"url": "https://t/{z}/{x}/{y}.png?token={key}"}}, "caveat"),
    ({"tiles": {"type": "xyz", "url": "https://t/{z}/{x}/{y}.png?token={key}"}}, "only a with_key"),
])
def test_an_address_with_a_key_says_where_it_goes_and_what_is_true_of_it(patch, message):
    with pytest.raises(ValidationError, match=message):
        Layer.model_validate({**BASE, **patch})


def test_a_band_is_only_for_tiles_the_globe_can_clip():
    with pytest.raises(ValidationError, match="lon_band"):
        TileSource.model_validate({"type": "geojson", "url": "https://x/a.json", "lon_band": (0.0, 10.0)})


def _banded(whole_band, part_band) -> tuple[Layer, Layer]:
    whole = Layer.model_validate({**CLOUDS, "tiles": {**SUBDAILY_TILES, "lon_band": whole_band}})
    part = Layer.model_validate({**CLOUDS, "id": "clouds_west", "part_of": "clouds_east",
                                 "tiles": {**SUBDAILY_TILES, "lon_band": part_band}})
    return whole, part


def test_the_discs_of_one_picture_never_overlap():
    Registry(layers=_banded((-106.0, 50.0), (-180.0, -106.0)))
    with pytest.raises(ValidationError, match="overlap"):
        Registry(layers=_banded((-120.0, 50.0), (-180.0, -106.0)))
    with pytest.raises(ValidationError, match="every disc"):
        Registry(layers=_banded(None, (-180.0, -106.0)))


def test_the_committed_clouds_are_one_row_of_three_discs():
    compiled = compile_registry(load_registry(ROOT / "configs" / "layers.yaml"), today=date(2026, 11, 22))
    discs = {entry["id"]: entry for entry in compiled["layers"] if "goes_east_infrared" in (entry["id"], entry["part_of"])}
    assert set(discs) == {"goes_east_infrared", "goes_west_infrared", "himawari_infrared"}
    assert sorted(tuple(d["tiles"]["lon_band"]) for d in discs.values()) == [(-180, -106), (-106, 50), (50, 180)]


def test_a_part_has_no_parts_of_its_own_and_is_not_its_own_whole():
    whole, part = _parts()
    third = Layer.model_validate({**CLOUDS, "id": "clouds_asia", "part_of": "clouds_west"})
    with pytest.raises(ValidationError, match="itself a part"):
        Registry(layers=(whole, part, third))
    with pytest.raises(ValidationError, match="part of itself"):
        Layer.model_validate({**CLOUDS, "part_of": "clouds_east"})


def test_staleness_and_duplicates(tmp_path):
    """A layer older than its refresh interval is stale; duplicate ids are refused; panels must exist."""
    layer = Layer.model_validate({**BASE, "data_date": "2026-01-01", "refresh_interval_days": 30})
    assert layer.is_stale(date(2026, 3, 1)) and not layer.is_stale(date(2026, 1, 15))
    with pytest.raises(ValidationError, match="duplicate"):
        Registry(layers=(layer, layer))
    own = Layer.model_validate({**BASE, "id": "y", "origin": "own-model", "kind": "model", "trust_panel": "trust/y.json"})
    with pytest.raises(FileNotFoundError):
        compile_registry(Registry(layers=(own,)), trust_root=tmp_path)
    (tmp_path / "trust").mkdir()
    (tmp_path / "trust" / "y.json").write_text("{}")
    compiled = compile_registry(Registry(layers=(layer, own)), today=date(2026, 3, 1), trust_root=tmp_path)
    assert compiled["layers"][0]["stale"] is True


# ------------------------------------------------------------------ SGP4 and frames


def _vallado_vectors():
    """The SGP4-VER.TLE / tcppver.out pair shipped with the sgp4 package (Vallado et al. 2006)."""
    import sgp4

    folder = Path(sgp4.__file__).parent
    return (folder / "SGP4-VER.TLE").read_text().splitlines(), (folder / "tcppver.out").read_text().splitlines()


def test_sgp4_agrees_with_vallado_verification_vectors():
    """Before any propagator is trusted (P8-M3.2): satellite 00005 matches tcppver.out to 1 m at every step."""
    from sgp4.api import WGS72, Satrec

    tle, out = _vallado_vectors()
    i = next(n for n, line in enumerate(tle) if line.startswith("1 00005"))
    sat = Satrec.twoline2rv(tle[i], tle[i + 1], WGS72)
    start = next(n for n, line in enumerate(out) if line.strip().startswith("5 xx"))
    checked = 0
    for line in out[start + 1:]:
        parts = line.split()
        if not parts or "xx" in parts:
            break
        tsince = float(parts[0])
        expected = np.array([float(p) for p in parts[1:4]])
        err, r, _ = sat.sgp4_tsince(tsince)
        assert err == 0
        assert np.max(np.abs(np.array(r) - expected)) < 1e-3
        checked += 1
    assert checked >= 10


def test_gmst_and_frames():
    """GMST at J2000.0 is 280.46°; a TEME→ECEF rotation preserves |r|; RTN splits an along-track error."""
    assert np.degrees(gmst_rad(2451545.0)) == pytest.approx(280.4606, abs=1e-3)
    t = datetime(2026, 11, 13, 12, tzinfo=UTC)
    assert julian_date(t) == pytest.approx(2461358.0, abs=1e-6)
    r, _ = teme_to_ecef(np.array([7000.0, 0, 0]), np.array([0, 7.5, 0]), t)
    assert np.linalg.norm(r) == pytest.approx(7000.0)
    radial, along, cross = rtn_components(np.array([0.0, 2.0, 0.0]), np.array([7000.0, 0, 0]), np.array([0, 7.5, 0]))
    assert (radial, along, cross) == pytest.approx((0.0, 2.0, 0.0))
    with pytest.raises(ValueError):
        julian_date(datetime(2026, 1, 1))


def test_parse_eof():
    """ESA EOF orbit files parse to Earth-fixed km and km/s."""
    xml = b"""<Earth_Explorer_File><Data_Block><List_of_OSVs count="1"><OSV>
      <TAI>TAI=2026-11-12T00:00:37.000000</TAI><UTC>UTC=2026-11-12T00:00:00.000000</UTC>
      <X unit="m">1000.0</X><Y unit="m">-2000.0</Y><Z unit="m">7000000.0</Z>
      <VX unit="m/s">7500.0</VX><VY unit="m/s">0.0</VY><VZ unit="m/s">-1.0</VZ></OSV></List_of_OSVs></Data_Block></Earth_Explorer_File>"""
    (sv,) = parse_eof(xml)
    assert sv.time == datetime(2026, 11, 12, tzinfo=UTC)
    assert sv.r_km == pytest.approx([1.0, -2.0, 7000.0])
    assert sv.v_km_s == pytest.approx([7.5, 0.0, -0.001])


def test_orbit_files_are_size_capped_and_entity_free():
    """A hostile mirror cannot exhaust memory: oversized bodies, zip bombs and XML entities are refused."""
    import io
    import zipfile

    from eoatlas.orbits.validate import eof_from_zip

    with pytest.raises(ValueError, match="DTD or entities"):
        parse_eof(b'<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "aaaa">]><x>&a;</x>')
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("S1C_TEST.EOF", b"0" * 5000)
    assert len(eof_from_zip(buf.getvalue(), limit=10_000)) == 5000
    with pytest.raises(ValueError, match="unzipped"):
        eof_from_zip(buf.getvalue(), limit=1000)


def test_error_fits_and_the_age_limit_never_exceeds_the_evidence():
    """t* is the sooner of the linear and quadratic fits, capped at the oldest measured age (doc 03 §4)."""
    samples = [ErrorSample(t, 0, 0, 0.5 + 0.1 * t**2, 0) for t in np.linspace(0, 20, 40)]
    e0, growth = fit_error_growth(samples)
    qe0, qc = fit_quadratic_growth(samples)
    assert qe0 == pytest.approx(0.5, abs=1e-6) and qc == pytest.approx(0.1, abs=1e-6)
    model = {"e0_km": e0, "growth_km_per_day": growth, "quad_e0_km": qe0, "quad_c_km_per_day2": qc,
             "max_measured_age_days": 20.0}
    limit, reason = age_limit(model, 250.0, 0.1)
    linear = (25.0 - e0) / growth
    quadratic = np.sqrt(24.5 / 0.1)
    assert limit == pytest.approx(min(linear, quadratic)) and limit < 20.0
    assert reason == ("linear fit" if linear < quadratic else "quadratic fit")
    slow = {**model, "growth_km_per_day": 0.01, "quad_c_km_per_day2": 0.0001}
    assert age_limit(slow, 250.0, 0.1) == (20.0, "oldest measured age (no evidence beyond it)")
    with pytest.raises(ValueError):
        fit_error_growth(samples[:2])


# ------------------------------------------------------------------ fleet and the elements job


def test_fleet_states_status_and_never_draws_ended_satellites():
    """Sentinel-1A ended in June 2026: it is listed, and its footprint is never drawn."""
    assert not BY_NORAD[39634].draws_footprint
    assert BY_NORAD[62261].draws_footprint and BY_NORAD[100690].status == "commissioning"
    assert len({s.norad for s in FLEET}) == len(FLEET)


class _FakeClient:
    def __init__(self, records):
        self.records, self.calls = records, 0

    def get(self, url):
        self.calls += 1

        class R:
            def raise_for_status(self):
                return None

            def json(inner):
                return self.records

        return R()


def test_elements_are_fetched_at_most_once_per_update(tmp_path):
    """CelesTrak updates every two hours; a second fetch inside the window is refused, not sent."""
    cache = tmp_path / "gp.json"
    client = _FakeClient([{"NORAD_CAT_ID": 62261, "EPOCH": "2026-11-13T03:19:12.142272"}])
    now = datetime(2026, 11, 13, 12, tzinfo=UTC)
    el.fetch_gp(cache, now=now, client=client)
    with pytest.raises(el.TooSoon):
        el.fetch_gp(cache, now=now + timedelta(minutes=30), client=client)
    el.fetch_gp(cache, now=now + timedelta(hours=2, minutes=1), client=client)
    assert client.calls == 2 * len(el.GP_URLS)


def test_a_failed_query_does_not_make_the_retry_ask_again_for_the_answered_ones(tmp_path):
    """CelesTrak blocks repeat downloads inside two hours: answered queries are cached one by one."""
    class Flaky(_FakeClient):
        def get(self, url):
            if url == el.GP_URLS[1] and self.calls == 1:
                self.calls += 1
                raise RuntimeError("network down")
            return super().get(url)

    cache = tmp_path / "gp.json"
    now = datetime(2026, 11, 13, 12, tzinfo=UTC)
    client = Flaky([{"NORAD_CAT_ID": 62261, "EPOCH": "2026-11-13T03:19:12"}])
    with pytest.raises(RuntimeError):
        el.fetch_gp(cache, now=now, client=client)
    asked = []
    client.get = lambda url, _get=_FakeClient.get: (asked.append(url), _get(client, url))[1]
    el.fetch_gp(cache, now=now + timedelta(minutes=10), client=client)
    assert asked == list(el.GP_URLS[1:])
    assert json.loads(cache.read_text())["fetched"] == now.isoformat(timespec="seconds")


def test_a_satellite_in_two_groups_keeps_its_newest_record(tmp_path):
    client = _FakeClient([{"NORAD_CAT_ID": 62261, "EPOCH": "2026-11-13T03:19:12"},
                          {"NORAD_CAT_ID": 62261, "EPOCH": "2026-11-12T03:19:12"}])
    records = el.fetch_gp(tmp_path / "gp.json", now=datetime(2026, 11, 13, 12, tzinfo=UTC), client=client)
    assert [r["EPOCH"] for r in records] == ["2026-11-13T03:19:12"]


def test_group_queries_keep_only_fleet_members(tmp_path):
    client = _FakeClient([{"NORAD_CAT_ID": 62261, "EPOCH": "2026-11-13T03:19:12"},
                          {"NORAD_CAT_ID": 99999, "EPOCH": "2026-11-13T03:19:12"}])
    records = el.fetch_gp(tmp_path / "gp.json", now=datetime(2026, 11, 13, 12, tzinfo=UTC), client=client)
    assert [int(r["NORAD_CAT_ID"]) for r in records] == [62261]


def test_partners_make_the_layers_and_say_how_long_they_have_left():
    partners = [s for s in FLEET if s.group == "partner"]
    assert {s.norad for s in partners} == {39084, 49260, 43013, 54234, 37849, 25994, 27424}
    assert not BY_NORAD[37849].draws_footprint and "2 November 2026" in BY_NORAD[37849].note
    assert all("projected" in BY_NORAD[n].note for n in (25994, 27424))
    assert {s.swath.sees for s in FLEET} == {"optical", "radar", "atmosphere", "altimetry"}


def test_published_elements_carry_epoch_status_and_limit(tmp_path):
    """Every fleet member is published; a missing record is flagged, not silently dropped (R3)."""
    records = [{"NORAD_CAT_ID": 62261, "EPOCH": "2026-11-13T03:19:12.142272"}]
    payload = el.publish(records, el.load_error_model(tmp_path / "absent.json"), tmp_path / "e.json", fetched="t")
    s1c = next(s for s in payload["satellites"] if s["norad"] == 62261)
    assert s1c["epoch"].endswith("Z") and s1c["age_limit_days"] > 0 and not s1c["missing_elements"]
    assert payload["error_model"]["source"] == "provisional"
    assert sum(s["missing_elements"] for s in payload["satellites"]) == len(FLEET) - 1
    assert json.loads((tmp_path / "e.json").read_text())["attribution"].startswith("Orbital elements: CelesTrak")


def test_omm_with_six_digit_catalogue_number_propagates():
    """Sentinel-3C (100690) has no TLE; its OMM record must still initialise SGP4 (SOURCES row 14)."""
    from eoatlas.orbits.validate import satrec_from_omm

    omm = {"OBJECT_NAME": "SENTINEL-3C", "OBJECT_ID": "2026-209B", "EPOCH": "2026-11-12T03:55:11.431200",
           "MEAN_MOTION": 14.26, "ECCENTRICITY": 0.0001, "INCLINATION": 98.65, "RA_OF_ASC_NODE": 20.0,
           "ARG_OF_PERICENTER": 90.0, "MEAN_ANOMALY": 270.0, "EPHEMERIS_TYPE": 0, "CLASSIFICATION_TYPE": "U",
           "NORAD_CAT_ID": 100690, "ELEMENT_SET_NO": 999, "REV_AT_EPOCH": 900, "BSTAR": 0.0001,
           "MEAN_MOTION_DOT": 0.0, "MEAN_MOTION_DDOT": 0.0}
    sat = satrec_from_omm(omm)
    err, r, _ = sat.sgp4_tsince(10.0)
    assert err == 0 and 7000 < np.linalg.norm(r) < 7300
