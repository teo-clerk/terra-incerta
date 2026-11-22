"""GIBS colormaps for the registry's overlays, fetched once and reduced to what the page draws and reads.

Each colormap (``gibs.earthdata.nasa.gov/colormaps/v1.3/<name>.xml``) lists every colour a layer's PNG tiles can
contain and the value range it stands for. The page draws the legend from it, and reads the value under the cursor
by matching a tile pixel to an entry. Transparent entries (no data, cloud, night) are never drawn, so they are left
out: a transparent pixel is an abstention, explained by the layer's own words.

One key is not a GIBS colormap: EUMETView's grey style for Meteosat's 10.5 µm picture (``EUMETVIEW_GREY``). Its
style definition (GetStyles) gives the grey ramp over the picture's 8-bit values, and its legend (GetLegendGraphic, a
picture) the temperatures at the ends; the key is derived from both, and refused if the style is not the one read.

The XML is parsed with the standard library: expat 2.4 and later caps entity amplification ("billion laughs"),
and the only inputs are NASA GIBS and EUMETView over https.

``eoatlas-legends`` (NETWORK) writes ``web/public/data/legends.json``.
"""

from __future__ import annotations

import argparse
import logging
import re
import xml.etree.ElementTree as ET
from datetime import UTC, datetime
from pathlib import Path
from typing import Protocol

from eoatlas.naturalearth import client as http_client
from eoatlas.naturalearth import write_json_atomic
from eoatlas.registry import load_registry

COLORMAP_URL = "https://gibs.earthdata.nasa.gov/colormaps/v1.3/{name}.xml"
USER_AGENT = "eoatlas-legends/0.1"
RANGE = re.compile(r"^([\[(])([^,\]]+)(?:,([^)\]]+))?([)\]])$")
NAME = re.compile(r"^[A-Za-z0-9_]+$")
log = logging.getLogger("eoatlas.legends")

#: EUMETView's grey style for MTG-I's 10.5 µm picture, as the registry names its key.
EUMETVIEW_GREY = "EUMETView_MTG_IR105_Grayscale"
EUMETVIEW_STYLE = "mtg_fd_ir105_hrfi_grayscale"
EUMETVIEW_STYLES_URL = (
    "https://view.eumetsat.int/geoserver/mtg_fd/ows?service=WMS&version=1.1.1&request=GetStyles&layers=ir105_hrfi"
)
#: The style as read on 2026-11-22: value 0 transparent (off the disc), 1 near white, 255 near black, linear between.
EUMETVIEW_RAMP = (("#000000", 0.0, 0), ("#fefefe", 1.0, 1), ("#010101", 1.0, 255))
#: The temperatures EUMETView's legend for the style prints at its ends (GetLegendGraphic, read 2026-11-22). The
#: colour styles' legends (−73, −32 and −22 °C at values 17, 111 and 135) fall on the same line. The legend is a
#: picture, so a change to its range alone would not be noticed here; the style check below guards the greys.
COLDEST_C, WARMEST_C = -80.0, 30.0
WHITEST, BLACKEST = 254, 1


class _Response(Protocol):
    text: str

    def raise_for_status(self) -> object: ...


class _Client(Protocol):
    def get(self, url: str) -> _Response: ...


def _range_label(value: str) -> str:
    """``[0.00,0.15)`` and ``(180.0,180.6]`` → ``0.00–0.15`` and ``180.0–180.6``; ``[7]`` → ``7``. An open end says
    whether its bound is included: ``[-INF,0)`` → ``< 0``, ``(-INF,0]`` → ``≤ 0``, ``[32,+INF)`` → ``≥ 32``,
    ``(5,+INF)`` → ``> 5``."""
    m = RANGE.match(value.strip())
    if not m:
        return value
    opens, low, high, closes = m.group(1), m.group(2).strip(), (m.group(3) or "").strip(), m.group(4)
    if not high:
        return low
    if low.upper() == "-INF":
        return f"{'≤' if closes == ']' else '<'} {high}"
    if high.upper() == "+INF":
        return f"{'≥' if opens == '[' else '>'} {low}"
    # "-3.0–-2.9" reads as a typo; with a negative bound the range is spelled out.
    return f"{low} to {high}" if low.startswith("-") or high.startswith("-") else f"{low}–{high}"


def _rgb(text: str) -> list[int]:
    parts = [int(p) for p in text.split(",")]
    if len(parts) != 3 or not all(0 <= p <= 255 for p in parts):
        raise ValueError(f"not an RGB triple: {text!r}")
    return parts


def parse_colormap(xml_text: str) -> dict:
    """The visible colour maps in one GIBS colormap file, each entry with its RGB and a label."""
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError as e:
        raise ValueError(f"colormap is not XML: {e}") from e
    maps = []
    for cmap in root.findall("ColorMap"):
        entries = []
        for entry in cmap.findall("Entries/ColorMapEntry"):
            if entry.get("transparent") == "true":
                continue
            label = entry.get("label") or _range_label(entry.get("value") or entry.get("sourceValue") or "")
            if not label:
                raise ValueError(f"colormap entry {entry.get('ref')} has no label and no value")
            entries.append({"rgb": _rgb(entry.get("rgb", "")), "label": label})
        if not entries:
            continue
        legend = cmap.find("Legend")
        maps.append({
            "title": cmap.get("title", ""),
            "units": cmap.get("units", ""),
            "legend_type": legend.get("type", "continuous") if legend is not None else "continuous",
            "min_label": legend.get("minLabel") if legend is not None else None,
            "max_label": legend.get("maxLabel") if legend is not None else None,
            "entries": entries,
        })
    if not maps:
        raise ValueError("colormap has no visible entries")
    return {"maps": maps}


def eumetview_temperature(value: int) -> float:
    """The brightness temperature (°C) of one of the picture's 8-bit values (1 to 255), on the legend's line."""
    return COLDEST_C + (value - 1) * (WARMEST_C - COLDEST_C) / 254


def _style_ramp(style: ET.Element) -> tuple[tuple[str, float, int], ...]:
    """One style's colour map as (colour, opacity, value) triples; a stepped map or a stretch is not a plain ramp."""
    for cmap in style.findall(".//{*}ColorMap"):
        if cmap.get("type", "ramp") != "ramp":
            raise ValueError(f"EUMETView's grey style is no longer a ramp ({cmap.get('type')!r})")
    if any(len(list(c)) for c in style.findall(".//{*}ContrastEnhancement")):
        raise ValueError("EUMETView's grey style now stretches its contrast")
    try:
        return tuple((e.get("color", "").lower(), float(e.get("opacity", "1")), int(e.get("quantity", "")))
                     for e in style.findall(".//{*}ColorMapEntry"))
    except ValueError as e:
        raise ValueError(f"EUMETView's grey style has an entry it cannot read: {e}") from e


def _grey_ramp(sld_text: str) -> tuple[tuple[str, float, int], ...]:
    """The colour map of EUMETView's grey style in a GetStyles answer; every copy of the style must agree."""
    try:
        root = ET.fromstring(sld_text)
    except ET.ParseError as e:
        raise ValueError(f"EUMETView's styles are not XML: {e}") from e
    ramps = {_style_ramp(s) for s in root.findall(".//{*}UserStyle") if (s.findtext("{*}Name") or "").strip() == EUMETVIEW_STYLE}
    if not ramps:
        raise ValueError(f"EUMETView's grey style {EUMETVIEW_STYLE} is not in its styles")
    if len(ramps) > 1:
        raise ValueError("EUMETView's grey style is listed twice, differently")
    return ramps.pop()


def eumetview_grey(client: _Client) -> dict:
    """Meteosat's grey key: each grey a tile can hold (254, white, to 1, black) with its temperature in whole degrees,
    the ends open. EUMETView's PNGs hold about every other grey, so a reading is good to about a degree."""
    resp = client.get(EUMETVIEW_STYLES_URL)
    resp.raise_for_status()
    ramp = _grey_ramp(resp.text)
    if ramp != EUMETVIEW_RAMP:
        raise ValueError(f"EUMETView's grey style changed ({ramp!r}); read its legend again before keying it")

    def label(grey: int) -> str:
        if grey == WHITEST:
            return f"\u2264 {COLDEST_C:.0f}"
        if grey == BLACKEST:
            return f"\u2265 {WARMEST_C:.0f}"
        celsius = COLDEST_C + (WHITEST - grey) * (WARMEST_C - COLDEST_C) / (WHITEST - BLACKEST)
        return f"{round(celsius):d}"

    entries = [{"rgb": [g, g, g], "label": label(g)} for g in range(WHITEST, BLACKEST - 1, -1)]
    return {"url": EUMETVIEW_STYLES_URL, "maps": [{
        "title": "Brightness temperature, 10.5 \u00b5m", "units": "\u00b0C", "legend_type": "continuous",
        "min_label": entries[0]["label"], "max_label": entries[-1]["label"], "entries": entries,
    }]}


def build(names: list[str], client: _Client, out: Path) -> dict:
    """Fetch each named colormap once, parse it, and write the legends file atomically."""
    colormaps = {}
    for name in dict.fromkeys(names):
        if not NAME.match(name):
            raise ValueError(f"not a GIBS colormap name: {name!r}")
        if name == EUMETVIEW_GREY:
            colormaps[name] = eumetview_grey(client)
            continue
        url = COLORMAP_URL.format(name=name)
        resp = client.get(url)
        resp.raise_for_status()
        colormaps[name] = {"url": url, **parse_colormap(resp.text)}
    data = {"fetched": datetime.now(UTC).isoformat(timespec="seconds"), "colormaps": colormaps}
    write_json_atomic(out, data)
    return data


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--registry", type=Path, default=Path("configs/layers.yaml"))
    parser.add_argument("--out", type=Path, default=Path("web/public/data/legends.json"))
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    names = [layer.legend.colormap for layer in load_registry(args.registry).layers
             if layer.legend is not None and layer.legend.type == "colormap"]
    with http_client(USER_AGENT) as client:
        data = build(names, client, args.out)
    log.info("wrote %d colormaps to %s", len(data["colormaps"]), args.out)
    return 0


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
