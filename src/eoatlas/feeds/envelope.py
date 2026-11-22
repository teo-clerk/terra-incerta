"""A feed file's envelope: which feed, when written, the time its records are true for, their source, terms and
credit, and which parts were kept from an older fetch. The page checks the same shape (web/src/feeds/envelope.ts)."""

import re
from datetime import UTC, datetime
from typing import Any

MAX_TEXT = 500
"""Credits and terms are sentences, not documents."""

_INSTANT = re.compile(r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z\Z")


def instant(t: datetime) -> str:
    """A UTC instant as the page reads it: ``2026-11-22T07:50:00Z``."""
    if t.tzinfo is None:
        raise ValueError("a feed's times must say their time zone")
    return t.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def envelope(
    feed: str,
    *,
    version: int,
    true_at: datetime,
    source: str,
    licence: str,
    attribution: str,
    records: Any,
    partial: list[str] | None = None,
    generated: datetime | None = None,
) -> dict[str, Any]:
    """The file a feed job writes; checked before it is returned."""
    out = {
        "feed": feed,
        "version": version,
        "generated": instant(generated or datetime.now(UTC)),
        "true_at": instant(true_at),
        "source": source,
        "licence": licence,
        "attribution": attribution,
        "partial": list(partial or []),
        "records": records,
    }
    validate(out, feed)
    return out


def _text(value: object) -> bool:
    """Counted as the page counts it (a JavaScript string's length, in UTF-16 units), so a credit with characters
    beyond the first plane is not passed here and refused there."""
    return isinstance(value, str) and len(value) > 0 and len(value.encode("utf-16-le")) // 2 <= MAX_TEXT


def validate(e: object, feed: str) -> None:
    """Raise ValueError unless ``e`` is an envelope of ``feed``."""
    if not isinstance(e, dict):
        raise ValueError("a feed file is an object")
    if e.get("feed") != feed:
        raise ValueError(f"not the {feed} feed")
    version = e.get("version")
    if not isinstance(version, int) or isinstance(version, bool) or version < 1:
        raise ValueError("the version is a whole number from 1")
    for key in ("generated", "true_at"):
        if not isinstance(e.get(key), str) or not _INSTANT.match(e[key]):
            raise ValueError(f"{key} is not a UTC instant")
    for key in ("source", "licence", "attribution"):
        if not _text(e.get(key)):
            raise ValueError(f"{key} must be words, at most {MAX_TEXT} characters")
    partial = e.get("partial")
    if not isinstance(partial, list) or not all(isinstance(p, str) for p in partial):
        raise ValueError("partial lists the parts' names")
    if "records" not in e or e["records"] is None:
        raise ValueError("a feed file has records")
