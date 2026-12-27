"""The floods feed: Copernicus EMS's newest delineation of each area, chosen from the mirror's combined file by its
attributes and trimmed for a phone. The mirror is played here by a small server that answers byte ranges."""

import io
import json
import struct
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import numpy as np
import pyarrow as pa
import pyarrow.parquet as pq
import pytest

from eoatlas.feeds import cli, floods, outlines
from eoatlas.feeds import outside as od
from eoatlas.feeds.envelope import validate

NOW = datetime(2026, 12, 27, 6, 0, tzinfo=UTC)
BUILT = "2026-12-26T05:06:14Z"
SAMPLE = Path("web/public/data/feeds/floods.json")


def wkb(*polygons, order="<") -> bytes:
    """A MultiPolygon in WKB, each polygon a list of rings of (lon, lat)."""
    head = bytes([1 if order == "<" else 0])
    out = head + struct.pack(f"{order}II", 6, len(polygons))
    for rings in polygons:
        out += head + struct.pack(f"{order}II", 3, len(rings))
        for ring in rings:
            out += struct.pack(f"{order}I", len(ring)) + b"".join(struct.pack(f"{order}2d", *p) for p in ring)
    return out


def square(lon=10.0, lat=0.0, side=0.01):
    return [(lon, lat), (lon + side, lat), (lon + side, lat + side), (lon, lat + side), (lon, lat)]


def row(**over) -> dict:
    base = {
        "activation": "EMSR936", "activation_name": "Flood in Ecuador", "category": "Flood", "countries": ["Ecuador"],
        "activation_time": datetime(2026, 11, 16, 17, 2, tzinfo=UTC), "aoi_number": 1, "aoi_name": "Milagro",
        "product_type": "DEL", "product": "DEL_PRODUCT", "monitoring_number": 0, "source_layer": "observedEventA",
        "notation": "Flooded area", "dmg_src_date": "17/11/2026", "dmg_src_time": "T11:00:00Z",
        "dmg_src_name": "Sentinel-1", "dmg_src_resolution": "20.0 m", "dmg_src_phase": "Post-event",
        "geometry": wkb([square()]),
    }
    return {**base, **over}


def monitoring(n=1, date="18/11/2026", **over) -> dict:
    return row(product=f"DEL_MONIT{n:02d}", monitoring_number=n, dmg_src_date=date, dmg_src_name="TerraSAR-X", **over)


SCHEMA = pa.schema([
    ("activation", pa.string()), ("activation_name", pa.string()), ("category", pa.string()),
    ("countries", pa.list_(pa.string())), ("activation_time", pa.timestamp("ns", tz="UTC")), ("aoi_number", pa.int64()),
    ("aoi_name", pa.string()), ("product_type", pa.string()), ("product", pa.string()), ("monitoring_number", pa.int64()),
    ("source_layer", pa.string()), ("notation", pa.string()), ("dmg_src_date", pa.string()), ("dmg_src_time", pa.string()),
    ("dmg_src_name", pa.string()), ("dmg_src_resolution", pa.string()), ("dmg_src_phase", pa.string()),
    ("geometry", pa.binary()),
])


def parquet(rows: list[dict]) -> bytes:
    out = io.BytesIO()
    pq.write_table(pa.Table.from_pylist(rows, schema=SCHEMA), out)
    return out.getvalue()


class Mirror:
    """Answers HEAD and byte ranges as the mirror does, from ``rows``; counts what it was asked."""

    def __init__(self, rows, *, aois=None, built=BUILT, broken=()):
        files = {floods.EVENTS: parquet(rows), floods.AOIS: parquet(rows if aois is None else aois),
                 floods.ABOUT: json.dumps({"updated": built}).encode()}
        for activation in {r["activation"] for r in rows}:
            code = activation.lower()
            if activation not in broken:
                own = [r for r in rows if r["activation"] == activation]
                files[f"{floods.MIRROR}/flood/2026/{code}/{code}-observed-event/{code}-observed-event.parquet"] = parquet(own)
        self.files, self.asked = files, []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        self.asked.append((request.method, url, request.headers.get("range")))
        body = self.files.get(url)
        if body is None:
            return httpx.Response(404)
        headers = {"etag": '"v1"', "content-length": str(len(body))}
        if request.method == "HEAD":
            return httpx.Response(200, headers=headers)
        if asked := request.headers.get("range"):
            assert request.headers["if-match"] == '"v1"'
            first, last = map(int, asked.removeprefix("bytes=").split("-"))
            return httpx.Response(206, content=body[first:last + 1], headers={"content-range": f"bytes {first}-{last}/{len(body)}"})
        return httpx.Response(200, content=body)

    def fetch(self, **kwargs):
        with httpx.Client(transport=httpx.MockTransport(self)) as client:
            return floods.fetch(client, now=NOW, **kwargs)


def test_only_the_newest_delineation_of_an_area_is_kept():
    records = Mirror([row(), monitoring(1), monitoring(2, "20/11/2026"), row(aoi_number=2, aoi_name="Naranjito")]).fetch()
    assert [(a["id"], a["product"], a["imaged"]) for a in records["areas"]] == [
        ("EMSR936-1", "DEL_MONIT02", "2026-11-20T11:00:00Z"), ("EMSR936-2", "DEL_PRODUCT", "2026-11-17T11:00:00Z")]
    assert records["receded"] == 0


def test_an_older_extent_never_stands_in_for_a_newer_map_without_flood():
    dry = monitoring(1, notation="Not Applicable")
    records = Mirror([row(), dry, row(activation="EMSR940")]).fetch()
    assert [a["id"] for a in records["areas"]] == ["EMSR940-1"]
    assert records["receded"] == 1


def test_a_receded_area_is_counted_only_while_its_flood_would_still_be_shown():
    old = row(dmg_src_date="10/09/2026", activation_time=datetime(2026, 9, 9, tzinfo=UTC))
    dry = {**old, "product": "DEL_MONIT01", "monitoring_number": 1, "notation": "Not Applicable", "dmg_src_date": "14/09/2026"}
    assert Mirror([old, dry, row(activation="EMSR940")]).fetch()["receded"] == 0


def test_modelled_maximum_and_pre_event_extents_are_not_observed_flood():
    rows = [row(), row(aoi_number=2, source_layer="modelledEventA"), row(aoi_number=3, source_layer="maximumFloodExtentA"),
            row(aoi_number=4, dmg_src_phase="Pre.event"), row(aoi_number=5, notation="Flood trace"),
            row(aoi_number=6, dmg_src_phase=None), row(aoi_number=7, notation="Flooded Area")]
    assert sorted(a["aoi"] for a in Mirror(rows).fetch()["areas"]) == [1, 6, 7]


def test_a_later_grading_is_told_and_not_drawn():
    later = row(product_type="GRA", product="GRA_PRODUCT", dmg_src_date="19/11/2026", geometry=wkb([square(side=1)]))
    typo = row(product_type="GRA", product="GRA_MONIT01", monitoring_number=1, dmg_src_date="19/11/2029")
    earlier = row(product_type="FEP", product="FEP_PRODUCT", dmg_src_date="15/11/2026")
    only_graded = row(aoi_number=2, product_type="GRA", product="GRA_PRODUCT")
    [area] = Mirror([row(), later, typo, earlier, only_graded]).fetch()["areas"]
    assert area["later"] == {"type": "GRA", "imaged": "2026-11-19T11:00:00Z"}
    assert area["mapped_ha"] < 200


def test_images_outside_the_window_or_with_an_odd_date_are_left_out_and_counted():
    rows = [row(), row(aoi_number=2, dmg_src_date="15/112026"), row(aoi_number=3, dmg_src_date="31/02/2026"),
            row(aoi_number=4, dmg_src_date="28/12/2026"), row(aoi_number=5, dmg_src_date="27/09/2026"),
            row(aoi_number=6, dmg_src_date="28/09/2026")]
    records = Mirror(rows).fetch()
    assert sorted(a["aoi"] for a in records["areas"]) == [1, 6]
    assert records["undated"] == 3
    assert floods.build(records, now=NOW)["partial"] == ["3 areas whose newest delineation has no readable image date or product code"]


@pytest.mark.parametrize("odd", [{"product": "PRODUCT"}, {"product": "DEL"}, {"product": "DEL_" + "X" * 37}])
def test_a_product_code_the_page_would_refuse_never_reaches_the_file(odd):
    records = Mirror([row(), row(aoi_number=2, **odd), row(aoi_number=3, monitoring_number=-1)]).fetch()
    assert [a["aoi"] for a in records["areas"]] == [1]
    assert records["undated"] == 1


def test_an_area_mapped_from_several_images_gives_the_first_and_the_last():
    rows = [row(), row(dmg_src_time="09:30:00Z", dmg_src_name="ICEYE", geometry=wkb([square(lon=11)]))]
    [area] = Mirror(rows).fetch()["areas"]
    assert (area["imaged_from"], area["imaged"]) == ("2026-11-17T09:30:00Z", "2026-11-17T11:00:00Z")
    assert area["sensors"] == ["Sentinel-1", "ICEYE"]
    assert area["patches"] == len(area["polygons"]) == 2


def test_an_outline_that_covers_far_more_than_was_mapped_is_not_drawn(monkeypatch):
    """Half of the field is small dry islands: with room for 20 vertices they would all be drawn as flooded."""
    monkeypatch.setattr(floods, "MAX_AREA_VERTICES", 20)
    islands = [square(10.0002 + i * 1.2e-3, 0.0002 + j * 1.2e-3, 9e-4) for i in range(8) for j in range(8)]
    records = Mirror([row(), row(aoi_number=2, geometry=wkb([square(), *islands]))]).fetch()
    assert [a["aoi"] for a in records["areas"]] == [1]
    assert records["undrawn"] == ["EMSR936-2"]


def test_the_shapes_come_from_the_activations_own_file_and_never_from_the_combined_one():
    mirror = Mirror([row()])
    read = mirror.fetch()
    assert read["areas"][0]["polygons"] == [[[list(p) for p in square()]]]
    [(_, url, _), *_] = [a for a in mirror.asked if "/flood/2026/emsr936/" in a[1]]
    assert url.endswith("emsr936-observed-event.parquet")
    assert "geometry" not in floods.COLUMNS


@pytest.mark.parametrize(("category", "folder"), [("Storm", "storm/2026"), ("Mass movement", "mass-movement"), ("Other", "other")])
def test_an_activation_is_filed_by_category_and_only_some_by_year(category, folder):
    moment = datetime(2026, 11, 17, tzinfo=UTC)
    extent = floods.Extent(("EMSR900", 1), "DEL_PRODUCT", 0, row(category=category), moment, moment, (), (), None)
    assert floods.shapes_url(extent) == f"{floods.MIRROR}/{folder}/emsr900/emsr900-observed-event/emsr900-observed-event.parquet"


def test_one_unreadable_activation_is_named_and_the_others_kept():
    records = Mirror([row(), row(activation="EMSR940")], broken=("EMSR936",)).fetch()
    assert [a["id"] for a in records["areas"]] == ["EMSR940-1"]
    assert records["unread"] == ["EMSR936"]
    assert floods.build(records, now=NOW)["partial"] == ["EMSR936: its shapes could not be read"]


def test_an_area_whose_shapes_are_missing_or_vanish_is_named_and_never_dropped_in_silence():
    speck = wkb([square(side=1e-6)])
    mirror = Mirror([row(), row(aoi_number=2), row(aoi_number=3, geometry=speck), row(aoi_number=4, geometry=None)])
    own = next(u for u in mirror.files if "/emsr936/" in u)
    mirror.files[own] = parquet([row(), row(aoi_number=3, geometry=speck), row(aoi_number=4, geometry=None)])
    records = mirror.fetch()
    assert [a["id"] for a in records["areas"]] == ["EMSR936-1"]
    assert records["undrawn"] == ["EMSR936-2", "EMSR936-3", "EMSR936-4"]
    assert records["unread"] == []
    assert floods.build(records, now=NOW)["partial"] == ["EMSR936-2, EMSR936-3, EMSR936-4: mapped, but with no shape that can be drawn"]


def test_no_readable_shape_at_all_keeps_the_last_file():
    with pytest.raises(ValueError, match="no activation's shapes"):
        Mirror([row()], broken=("EMSR936",)).fetch()


def test_a_season_without_floods_is_an_empty_file_not_a_failure():
    data = floods.build(Mirror([row(dmg_src_date="01/08/2026")]).fetch(), now=NOW)
    assert data["records"]["areas"] == []


def test_an_unchanged_mirror_is_asked_once_and_its_old_images_still_expire():
    mirror = Mirror([row(), row(aoi_number=2, dmg_src_date="28/09/2026", dmg_src_time="T20:00:00Z")])
    first = floods.build(mirror.fetch(), now=NOW)
    mirror.asked.clear()
    with httpx.Client(transport=httpx.MockTransport(mirror)) as client:
        again = floods.fetch(client, now=NOW + timedelta(hours=20), previous=first)
    assert [a[1] for a in mirror.asked] == [floods.ABOUT]
    assert [a["aoi"] for a in again["areas"]] == [1]


def test_an_unchanged_mirror_is_read_again_after_a_day_so_its_counts_do_not_grow_old():
    mirror = Mirror([row(aoi_number=1, dmg_src_date="29/09/2026"), {**row(aoi_number=1, dmg_src_date="30/09/2026"),
                     "product": "DEL_MONIT01", "monitoring_number": 1, "notation": "Not Applicable"}, row(aoi_number=2)])
    first = floods.build(mirror.fetch(), now=NOW)
    assert first["records"]["receded"] == 1
    with httpx.Client(transport=httpx.MockTransport(mirror)) as client:
        soon = floods.fetch(client, now=NOW + timedelta(hours=23), previous=first)
        later = floods.fetch(client, now=NOW + timedelta(days=3), previous=first)
    assert (soon["read"], later["read"]) == ("2026-12-27T06:00:00Z", "2026-12-30T06:00:00Z")
    assert later["receded"] == 0


@pytest.mark.parametrize("change", [{"mirror_built": "2026-12-25T05:00:00Z"}, {"unread": ["EMSR940"]}, {"areas": None}, {"undrawn": None}, {"read": None}, {"read": "2026-12-27T06:00:01Z"}])
def test_a_rebuilt_mirror_or_an_incomplete_last_file_is_read_again(change):
    mirror = Mirror([row()])
    first = floods.build(mirror.fetch(), now=NOW)
    mirror.asked.clear()
    mirror.fetch(previous={**first, "records": {**first["records"], **change}})
    assert any(a[1] == floods.EVENTS for a in mirror.asked)


@pytest.mark.parametrize("body", [b"{}", b"[]", b'{"updated": "yesterday"}', b'{"updated": "2026-12-28T00:00:00Z"}'])
def test_a_mirror_that_does_not_say_when_it_was_built_is_refused(body):
    with pytest.raises(ValueError, match="when it was built"):
        floods.mirror_built(body, now=NOW)


def test_the_areas_with_the_latest_images_are_kept_and_the_rest_counted(monkeypatch):
    monkeypatch.setattr(floods, "MAX_AREAS", 2)
    records = Mirror([row(aoi_number=n, dmg_src_date=f"{n + 10}/11/2026") for n in range(1, 5)]).fetch()
    assert [a["aoi"] for a in records["areas"]] == [4, 3]
    assert records["beyond"] == 2


def test_names_are_cleaned_and_odd_activations_are_not_read():
    rows = [row(aoi_name="Mila\u202egro\n", activation_name="x" * 500), row(activation="../../etc", aoi_number=2)]
    good = [r for r in rows if r["activation"].startswith("EMSR")]
    mirror = Mirror(good)
    mirror.files[floods.EVENTS] = parquet(rows)
    [area] = mirror.fetch()["areas"]
    assert area["aoi_name"] == "Mila gro"
    assert len(area["activation_name"]) == floods.NAME_LEN


def test_a_file_replaced_during_the_run_is_refused():
    mirror = Mirror([row()])

    def moved(request):
        return httpx.Response(412) if request.headers.get("range") else mirror(request)

    with httpx.Client(transport=httpx.MockTransport(moved)) as client, pytest.raises(httpx.HTTPStatusError):
        floods.fetch(client, now=NOW)


def test_a_run_never_reads_more_than_its_cap(monkeypatch):
    monkeypatch.setattr(floods, "MAX_ATTRIBUTE_BYTES", 500)
    with pytest.raises(od.TooLarge):
        Mirror([row()]).fetch()


def test_a_server_without_a_strong_etag_is_not_read_by_range():
    def weak(request):
        body = json.dumps({"updated": BUILT}).encode()
        return httpx.Response(200, content=b"" if request.method == "HEAD" else body, headers={"etag": 'W/"1"'})

    with httpx.Client(transport=httpx.MockTransport(weak)) as client, pytest.raises(ValueError, match="strong ETag"):
        floods.fetch(client, now=NOW)


def test_the_command_writes_the_file_and_keeps_the_last_one_when_the_mirror_fails(tmp_path, monkeypatch):
    mirror = Mirror([row(dmg_src_date=f"{datetime.now(UTC) - timedelta(days=3):%d/%m/%Y}", activation_time=datetime.now(UTC))],
                    built=f"{datetime.now(UTC) - timedelta(hours=5):%Y-%m-%dT%H:%M:%SZ}")
    year = datetime.now(UTC).year
    mirror.files = {u.replace("/2026/", f"/{year}/"): b for u, b in mirror.files.items()}
    monkeypatch.setattr(od, "make_client", lambda: httpx.Client(transport=httpx.MockTransport(mirror)))
    assert cli.main(["floods", "--out", str(tmp_path)]) == 0
    written = (tmp_path / "floods.json").read_bytes()
    assert [a["id"] for a in json.loads(written)["records"]["areas"]] == ["EMSR936-1"]
    mirror.files.clear()
    assert cli.main(["floods", "--out", str(tmp_path)]) == 1
    assert (tmp_path / "floods.json").read_bytes() == written


def test_the_committed_sample_is_what_the_page_reads():
    data = json.loads(SAMPLE.read_text())
    validate(data, "floods")
    areas = data["records"]["areas"]
    assert data["attribution"] == "Copernicus Emergency Management Service (© European Union)"
    assert "not a complete archive" in data["source"]
    assert areas and len({a["id"] for a in areas}) == len(areas) <= floods.MAX_AREAS
    assert areas == sorted(areas, key=lambda a: a["imaged"], reverse=True)
    for a in areas:
        rings = [r for p in a["polygons"] for r in p]
        assert a["id"] == f"{a['activation']}-{a['aoi']}" and a["product"].startswith("DEL_")
        assert sum(map(len, rings)) <= floods.MAX_AREA_VERTICES
        assert all(len(r) >= 4 and r[0] == r[-1] for r in rings)
        assert 0 < a["drawn_ha"] <= a["mapped_ha"] * 1.05
        assert 20 <= a["within_m"] <= outlines.within_m(outlines.LAST_TOLERANCE)
        west, south, east, north = a["bbox"]
        assert west <= a["centre"][0] <= east and south <= a["centre"][1] <= north
    assert SAMPLE.stat().st_size < 1_000_000


def test_a_shape_is_read_in_either_byte_order_and_with_heights():
    ring = square()
    flat = struct.pack("<BIII", 1, 1003, 1, len(ring)) + b"".join(struct.pack("<3d", *p, 5.0) for p in ring)
    for data in (wkb([ring]), wkb([ring], order=">"), flat):
        [[outline]] = outlines.from_wkb(data)
        assert outline.tolist() == [list(p) for p in ring]


@pytest.mark.parametrize(("data", "why"), [
    (b"", "cut short"), (b"\x07" + b"\0" * 8, "not WKB"), (struct.pack("<BI2d", 1, 1, 0, 0), "not an area"),
    (wkb([square()])[:-4], "cut short"), (wkb([square()]) + b"x", "left over"), (wkb([square(lat=95)]), "not on Earth"),
    (wkb([[(float("nan"), 0.0), *square()]]), "not on Earth"),
])
def test_a_shape_that_is_not_an_area_on_earth_is_refused(data, why):
    with pytest.raises(ValueError, match=why):
        outlines.from_wkb(data)


def test_an_empty_hole_is_passed_over():
    [patch] = outlines.from_wkb(wkb([square(), []]))
    assert len(patch) == 1


def test_an_area_is_measured_without_its_holes():
    [whole] = outlines.from_wkb(wkb([square(side=0.1)]))
    [holed] = outlines.from_wkb(wkb([square(side=0.1), square(lon=10.02, lat=0.02, side=0.05)]))
    assert outlines.hectares(whole) == pytest.approx(12364, rel=0.005)
    assert outlines.hectares(holed) == pytest.approx(12364 * 0.75, rel=0.005)


def test_a_detailed_flood_is_made_to_fit_and_the_smallest_patches_go_first():
    saw = [(10 + i * 1e-4, 0.002 * (i % 2) * 0.01) for i in range(3000)]
    detailed = [*saw, (10.3, 0.2), (10.0, 0.2), saw[0]]
    patches = outlines.from_wkb(wkb([detailed], *[[square(lon=11 + n / 10, side=2e-4)] for n in range(50)]))
    drawn, _ = outlines.trimmed(patches, max_vertices=100, max_patches=30)
    assert sum(len(r) for p in drawn for r in p) <= 100
    assert outlines.hectares(drawn[0]) == pytest.approx(outlines.hectares(patches[0]), rel=0.01)
    assert len(drawn) <= 30


@pytest.mark.parametrize("max_vertices", [2000, 400, 60])
def test_no_outline_moves_farther_than_the_file_says(max_vertices):
    turn = np.linspace(0, 2 * np.pi, 4001)
    shore = 0.05 + 0.004 * np.sin(37 * turn) + 0.001 * np.sin(311 * turn)
    ring = np.column_stack([10 + shore * np.cos(turn), 45 + shore * np.sin(turn)])
    ring[-1] = ring[0]
    [[drawn]], within = outlines.trimmed([[ring]], max_vertices=max_vertices, max_patches=1)
    scale = np.array([np.cos(np.radians(45)), 1]) * 111_195
    line = np.asarray(drawn) * scale
    a, d = line[:-1], np.diff(line, axis=0)
    p = (ring * scale)[:, None, :]
    t = np.clip(((p - a) * d).sum(-1) / (d * d).sum(-1), 0, 1)
    moved = np.linalg.norm(p - (a + t[..., None] * d), axis=-1).min(axis=1).max()
    assert len(drawn) <= max_vertices
    assert moved <= within <= 6 * moved + 20 and within % 10 == 0


def test_the_file_says_how_far_an_outline_may_have_moved():
    [area] = Mirror([row()]).fetch()["areas"]
    assert area["within_m"] == 20


def test_a_mark_falls_inside_a_bent_outline_and_outside_its_hole():
    bent = [[0, 0], [3, 0], [3, 3], [2.9, 3], [2.9, 0.1], [0, 0.1], [0, 0]]
    lon, lat = outlines.inside([bent])
    assert 2.9 <= lon <= 3 and lat == pytest.approx(1.5, abs=0.01)
    lon, _ = outlines.inside([[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], [[1, 1], [9, 1], [9, 9], [1, 9], [1, 1]]])
    assert lon < 1 or lon > 9
