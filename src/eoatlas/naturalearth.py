"""Shared plumbing for the files built from Natural Earth (public domain): a pinned source, checked responses,
and writes that never leave a half-written or empty file in ``web/public/data``.

The GeoJSON comes from the project's GitHub mirror at a fixed commit, so a rebuild reproduces the shipped file
instead of silently picking up whatever ``master`` holds that day.
"""

from __future__ import annotations

import json
import math
import os
import tempfile
from pathlib import Path
from typing import Any

import httpx

#: nvkelso/natural-earth-vector at v5.1.2 (the last commit on master, 2022-06-02), read 2026-11-13.
NE_COMMIT = "ca96624a56bd078437bca8184e78163e5039ad19"
NE_BASE = f"https://raw.githubusercontent.com/nvkelso/natural-earth-vector/{NE_COMMIT}/geojson/"
TIMEOUT_S = 60


def ne_url(name: str) -> str:
    return NE_BASE + name


def features_of(collection: Any, minimum: int = 1) -> list[dict]:
    """The GeoJSON features, or a clear error for anything else (an error page, an empty or truncated file)."""
    if not isinstance(collection, dict) or not isinstance(collection.get("features"), list):
        raise ValueError("expected a GeoJSON FeatureCollection with a features list")
    features = collection["features"]
    if len(features) < minimum:
        raise ValueError(f"expected at least {minimum} features, got {len(features)}")
    return features


def fetch_features(client: httpx.Client, name: str, minimum: int) -> list[dict]:
    response = client.get(ne_url(name))
    response.raise_for_status()
    return features_of(response.json(), minimum)


def client(user_agent: str) -> httpx.Client:
    return httpx.Client(headers={"User-Agent": user_agent}, timeout=TIMEOUT_S, follow_redirects=True)


def on_globe(lat: float, lon: float) -> bool:
    """A finite position on the Earth (``abs(nan) > 90`` is False, so NaN needs its own test)."""
    return math.isfinite(lat) and math.isfinite(lon) and abs(lat) <= 90 and abs(lon) <= 180


#: Published data files are read by whatever serves the site: world-readable, like any static asset.
PUBLIC_FILE_MODE = 0o644


def write_json_atomic(path: Path, data: Any) -> None:
    """Compact JSON, written beside the target and moved into place; NaN is refused (browsers cannot parse it)."""
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(text)
        # mkstemp creates the file 0600; a web server running as another user would answer 403.
        os.chmod(tmp, PUBLIC_FILE_MODE)
        os.replace(tmp, path)
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise
