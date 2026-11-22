"""GIBS colormaps reduced to what the page draws and reads: the visible entries, each with a label."""

import json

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
