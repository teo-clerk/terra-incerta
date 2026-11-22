"""A feed file's envelope: which feed, the time it is true for, its source, licence and credit, and its records."""

from datetime import UTC, datetime

import pytest

from eoatlas.feeds.envelope import envelope, validate

TRUE_AT = datetime(2026, 11, 22, 7, 50, tzinfo=UTC)
NOW = datetime(2026, 11, 22, 8, 0, tzinfo=UTC)


def make(**changes):
    base = envelope(
        "catalogue",
        version=1,
        true_at=TRUE_AT,
        source="CelesTrak GP data (celestrak.org)",
        licence="No licence stated; CelesTrak's usage policy",
        attribution="Orbital elements: CelesTrak",
        records={"count": 0},
        generated=NOW,
    )
    return {**base, **changes}


def test_an_envelope_says_its_feed_times_source_licence_credit_and_records():
    e = make()
    assert e == {
        "feed": "catalogue",
        "version": 1,
        "generated": "2026-11-22T08:00:00Z",
        "true_at": "2026-11-22T07:50:00Z",
        "source": "CelesTrak GP data (celestrak.org)",
        "licence": "No licence stated; CelesTrak's usage policy",
        "attribution": "Orbital elements: CelesTrak",
        "partial": [],
        "records": {"count": 0},
    }
    validate(e, "catalogue")


def test_parts_kept_from_an_older_fetch_are_named():
    validate(make(partial=["geo"]), "catalogue")


@pytest.mark.parametrize(
    "changes",
    [
        {"feed": "launches"},
        {"version": 0},
        {"version": "1"},
        {"true_at": "2026-11-22"},
        {"generated": "2026-11-22T08:00:00+01:00"},
        {"source": ""},
        {"licence": "x" * 501},
        # 300 characters beyond the first plane are 600 UTF-16 units: the page's length, so refused as it would be.
        {"attribution": "\U0001F30D" * 300},
        {"attribution": None},
        {"partial": "geo"},
        {"partial": [3]},
    ],
)
def test_a_wrong_envelope_is_refused(changes):
    with pytest.raises(ValueError):
        validate(make(**changes), "catalogue")


def test_an_envelope_without_records_is_refused():
    e = make()
    del e["records"]
    with pytest.raises(ValueError):
        validate(e, "catalogue")


def test_times_must_be_aware():
    with pytest.raises(ValueError):
        envelope("catalogue", version=1, true_at=datetime(2026, 11, 22), source="s", licence="l", attribution="a", records={})


def test_a_credit_of_500_units_with_accents_passes():
    """Accented letters are one UTF-16 unit each, as one character each: only beyond the first plane do they differ."""
    validate(make(attribution="é" * 500), "catalogue")
