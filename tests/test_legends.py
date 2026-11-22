"""GIBS colormaps reduced to what the page draws and reads: the visible entries, each with a label."""

import json
import struct
from pathlib import Path

import pytest

from eoatlas import legends

SAMPLE = """<?xml version="1.0" encoding="UTF-8"?>
<ColorMaps>
  <ColorMap title="No Data">
    <Entries><ColorMapEntry rgb="0,0,0" transparent="true" nodata="true" ref="0"/></Entries>
    <Legend type="classification"><LegendEntry rgb="0,0,0" tooltip="No Data" id="0"/></Legend>
  </ColorMap>
  <ColorMap title="Sea Surface Temperature" units="&#176;C">
    <Entries>
      <ColorMapEntry rgb="43,0,26" transparent="false" sourceValue="[-INF,0.00)" value="[-INF,0.00)" ref="1"/>
      <ColorMapEntry rgb="45,0,28" transparent="false" sourceValue="[0.00,0.15)" value="[0.00,0.15)" ref="2"/>
      <ColorMapEntry rgb="240,240,128" transparent="false" value="[7]" ref="3"/>
      <ColorMapEntry rgb="250,250,250" transparent="false" value="[32.00,+INF)" ref="4"/>
      <ColorMapEntry rgb="9,9,9" transparent="false" label="Ice" ref="5"/>
      <ColorMapEntry rgb="8,8,8" transparent="false" value="[-3.0,-2.9)" ref="6"/>
    </Entries>
    <Legend type="continuous" minLabel="&lt; 0.00" maxLabel="&#8805; 32.00"/>
  </ColorMap>
</ColorMaps>"""


def test_parse_keeps_visible_entries_with_labels_and_units():
    parsed = legends.parse_colormap(SAMPLE)
    assert [m["title"] for m in parsed["maps"]] == ["Sea Surface Temperature"]
    sst = parsed["maps"][0]
    assert sst["units"] == "\u00b0C" and sst["legend_type"] == "continuous"
    assert sst["min_label"] == "< 0.00" and sst["max_label"] == "\u2265 32.00"
    assert [e["label"] for e in sst["entries"]] == ["< 0.00", "0.00\u20130.15", "7", "\u2265 32.00", "Ice", "-3.0 to -2.9"]
    assert sst["entries"][0]["rgb"] == [43, 0, 26]


@pytest.mark.parametrize(("value", "label"), [
    # Ranges open on the left, as the VIIRS brightness temperature colormap writes them.
    ("(180.0,180.6]", "180.0\u2013180.6"),
    ("(339.3,340.0]", "339.3\u2013340.0"),
    # The ends say whether their bound is included.
    ("(-INF,0]", "\u2264 0"),
    ("(5,+INF)", "> 5"),
    ("(-1.5,-0.5]", "-1.5 to -0.5"),
])
def test_range_labels_read_ranges_open_on_the_left(value, label):
    assert legends._range_label(value) == label


@pytest.mark.parametrize("bad", ["not xml", "<ColorMaps/>", '<ColorMaps><ColorMap title="x"><Entries>'
                                 '<ColorMapEntry rgb="1,2" transparent="false" label="a"/></Entries></ColorMap></ColorMaps>'])
def test_parse_rejects_what_it_cannot_read(bad):
    with pytest.raises(ValueError):
        legends.parse_colormap(bad)


class _Client:
    def __init__(self):
        self.urls = []

    def get(self, url):
        self.urls.append(url)

        class R:
            text = SAMPLE

            def raise_for_status(self):
                return None

        return R()


def test_build_fetches_each_colormap_once_and_writes_atomically(tmp_path):
    client = _Client()
    out = tmp_path / "legends.json"
    data = legends.build(["GHRSST_Sea_Surface_Temperature", "GHRSST_Sea_Surface_Temperature"], client, out)
    assert client.urls == [legends.COLORMAP_URL.format(name="GHRSST_Sea_Surface_Temperature")]
    assert json.loads(out.read_text())["colormaps"] == data["colormaps"]


def test_build_refuses_a_name_that_would_change_the_url(tmp_path):
    with pytest.raises(ValueError, match="colormap name"):
        legends.build(["../x"], _Client(), tmp_path / "l.json")


# ------------------------------------------------------------------ EUMETView's grey key

#: EUMETView's answer to GetStyles for mtg_fd:ir105_hrfi, as fetched on 2026-11-22: the grey style and two colour ones.
EUMETVIEW_SLD = (Path(__file__).parent / "fixtures" / "eumetview_ir105_styles.sld").read_text(encoding="utf-8")
#: A real 256 px tile of that style at the disc's eastern edge (EUMETSAT Meteosat product 2026, CC BY 4.0).
EDGE_TILE = Path(__file__).parents[1] / "web" / "e2e" / "fixtures" / "meteosat-ir105-edge.png"


class _SldClient:
    def __init__(self, text: str = EUMETVIEW_SLD):
        self.urls: list[str] = []
        self.text = text

    def get(self, url):
        self.urls.append(url)
        text = self.text if url == legends.EUMETVIEW_STYLES_URL else SAMPLE

        class R:
            def raise_for_status(self):
                return None

        r = R()
        r.text = text
        return r


def _palette(png: bytes) -> list[tuple[tuple[int, int, int], int]]:
    """A palette PNG's colours with their alpha (tRNS), straight from its chunks."""
    pos, chunks = 8, {}
    while pos < len(png):
        n, kind = struct.unpack(">I4s", png[pos:pos + 8])
        chunks[kind] = png[pos + 8:pos + 8 + n]
        pos += 12 + n
    plte = chunks[b"PLTE"]
    colours = [tuple(plte[i:i + 3]) for i in range(0, len(plte), 3)]
    alpha = list(chunks.get(b"tRNS", b"")) + [255] * len(colours)
    return [(c, alpha[i]) for i, c in enumerate(colours)]


def test_the_grey_key_is_derived_from_eumetviews_own_style():
    """White is −80 °C and colder, black 30 °C and warmer, linear between (EUMETView's legend for the style); each
    grey a tile can hold is a whole degree, the steps of its 8-bit picture being nearer one degree than a tenth."""
    cmap = legends.eumetview_grey(_SldClient())
    (grey,) = cmap["maps"]
    assert grey["units"] == "°C" and grey["min_label"] == "≤ -80" and grey["max_label"] == "≥ 30"
    entries = grey["entries"]
    assert len(entries) == 254 and entries[0] == {"rgb": [254, 254, 254], "label": "≤ -80"}
    assert entries[-1] == {"rgb": [1, 1, 1], "label": "≥ 30"}
    by_grey = {e["rgb"][0]: e["label"] for e in entries}
    # −80 + (254 − g) × 110 / 253: grey 128 is −25.2 °C, grey 200 is −56.5.
    assert by_grey[128] == "-25" and by_grey[200] == "-57"
    assert cmap["url"] == legends.EUMETVIEW_STYLES_URL


def test_the_grey_key_agrees_with_the_colour_styles_breakpoints():
    """The same line puts style_02's dark red end at −73 °C (q 17), its blue to white at −32 (q 111) and style_01's
    white at −22 (q 135), the temperatures their own legends print, so the scale is the one the legends describe."""
    temperature = legends.eumetview_temperature
    assert round(temperature(17)) == -73 and round(temperature(111)) == -32 and round(temperature(135)) == -22


def test_every_opaque_colour_a_real_tile_can_hold_is_in_the_key():
    """A reading never meets a colour outside the key: the tile's palette holds only greys 1 to 254 as opaque, the
    rest transparent (off the disc) or unused."""
    keyed = {tuple(e["rgb"]) for e in legends.eumetview_grey(_SldClient())["maps"][0]["entries"]}
    palette = _palette(EDGE_TILE.read_bytes())
    opaque = {c for c, a in palette if a == 255}
    assert opaque and opaque <= keyed
    assert any(a == 0 for _, a in palette)


def _grey_only(sld: str, old: str, new: str) -> str:
    """The fixture with one change made inside the grey style's first copy only."""
    start = sld.index("<sld:Name>mtg_fd_ir105_hrfi_grayscale</sld:Name>")
    end = sld.index("</sld:UserStyle>", start)
    return sld[:start] + sld[start:end].replace(old, new) + sld[end:]


@pytest.mark.parametrize("change", [
    ('color="#fefefe"', 'color="#ffffff"'),
    ('quantity="255"', 'quantity="250"'),
    ('quantity="255"', 'quantity="255.0"'),
    ('color="#000000" opacity="0"', 'color="#000000"'),
    ("<sld:ColorMap>", '<sld:ColorMap type="intervals">'),
    ("<sld:ContrastEnhancement/>", "<sld:ContrastEnhancement><sld:GammaValue>1.5</sld:GammaValue></sld:ContrastEnhancement>"),
])
def test_a_changed_grey_style_is_refused_not_guessed(change):
    """Any change to the greys (a colour, a value, an opaque edge, stepped colours, a stretch, or two copies that now
    differ) is refused: the key would no longer match the tiles."""
    sld = _grey_only(EUMETVIEW_SLD, *change)
    assert sld != EUMETVIEW_SLD, change
    with pytest.raises(ValueError, match="grey style"):
        legends.eumetview_grey(_SldClient(sld))


@pytest.mark.parametrize("sld", [
    EUMETVIEW_SLD.replace("<sld:Name>mtg_fd_ir105_hrfi_grayscale</sld:Name>", "<sld:Name>renamed</sld:Name>"),
    "not xml",
])
def test_a_missing_grey_style_or_an_unreadable_answer_is_refused(sld):
    with pytest.raises(ValueError, match="EUMETView's"):
        legends.eumetview_grey(_SldClient(sld))


def test_the_grey_style_is_read_whatever_the_case_of_its_colours():
    assert legends.eumetview_grey(_SldClient(EUMETVIEW_SLD.replace("#fefefe", "#FEFEFE")))["maps"][0]["entries"][0]["label"] == "\u2264 -80"


def test_the_tiles_are_asked_for_in_the_style_the_key_was_derived_from():
    """The key and the tiles name the same style, so a change to one cannot leave the other reading wrong numbers."""
    from eoatlas.registry import load_registry

    keyed = [layer for layer in load_registry(Path(__file__).parents[1] / "configs" / "layers.yaml").layers
             if layer.legend and layer.legend.colormap == legends.EUMETVIEW_GREY]
    assert keyed and all(f"STYLES={legends.EUMETVIEW_STYLE}&" in (layer.tiles.url or "") for layer in keyed)


def test_build_derives_eumetviews_key_and_fetches_gibs_for_the_rest(tmp_path):
    client = _SldClient()
    data = legends.build([legends.EUMETVIEW_GREY, "GHRSST_Sea_Surface_Temperature"], client, tmp_path / "l.json")
    assert client.urls == [legends.EUMETVIEW_STYLES_URL, legends.COLORMAP_URL.format(name="GHRSST_Sea_Surface_Temperature")]
    assert set(data["colormaps"]) == {legends.EUMETVIEW_GREY, "GHRSST_Sea_Surface_Temperature"}
