"""GIBS colormaps for the registry's overlays, fetched once and reduced to what the page draws and reads.

Each colormap (``gibs.earthdata.nasa.gov/colormaps/v1.3/<name>.xml``) lists every colour a layer's PNG tiles can
contain and the value range it stands for. The page draws the legend from it, and reads the value under the cursor
by matching a tile pixel to an entry. Transparent entries (no data, cloud, night) are never drawn, so they are left
out: a transparent pixel is an abstention, explained by the layer's own words.

The XML is parsed with the standard library: expat 2.4 and later caps entity amplification ("billion laughs"),
and the only input is NASA GIBS over https.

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


def build(names: list[str], client: _Client, out: Path) -> dict:
    """Fetch each named colormap once, parse it, and write the legends file atomically."""
    colormaps = {}
    for name in dict.fromkeys(names):
        if not NAME.match(name):
            raise ValueError(f"not a GIBS colormap name: {name!r}")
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
