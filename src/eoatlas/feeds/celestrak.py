"""One CelesTrak fetcher for every file made from its GP data (the curated elements and the catalogue feeds).

CelesTrak's usage policy (SOURCES.md row 14): GP data update every two hours and may be downloaded once per update;
a repeat inside the window is answered 403, and more than 50 errors in two hours sends the address to the firewall.
So each URL is asked at most once per two hours, every answer is cached as soon as it arrives, and a run stops at
its first failure, keeping the last good answers. A fresh runner gets the cache from the feeds branch.
"""

from __future__ import annotations

import gzip
import json
import logging
import zlib
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx

from eoatlas.naturalearth import write_json_atomic

MIN_INTERVAL = timedelta(hours=2)
USER_AGENT = "eoatlas-feeds/0.1"
log = logging.getLogger("eoatlas.feeds.celestrak")


def group_url(group: str) -> str:
    return f"https://celestrak.org/NORAD/elements/gp.php?GROUP={group}&FORMAT=JSON"


@dataclass(frozen=True)
class Fetched:
    """The last good answer of each URL, when it was given, and what failed in this run."""

    records: dict[str, list[dict]]
    times: dict[str, datetime]
    failed: tuple[str, ...]
    error: Exception | None
    #: The URLs this run asked and got an answer from.
    answered: tuple[str, ...] = ()


MAX_CACHE_BYTES = 200 * 1024 * 1024
"""The cache unpacked is a few megabytes; the packed file comes from the feeds branch, so its size is bounded too."""


def _gunzip(raw: bytes) -> bytes:
    """gzip's bytes inflated, refused past MAX_CACHE_BYTES (a crafted file could otherwise fill the runner's memory)."""
    inflate = zlib.decompressobj(wbits=16 + zlib.MAX_WBITS)
    try:
        out = inflate.decompress(raw, MAX_CACHE_BYTES)
    except zlib.error as exc:
        raise gzip.BadGzipFile(f"the packed cache is damaged ({exc})") from exc
    if inflate.unconsumed_tail or len(out) >= MAX_CACHE_BYTES:
        raise gzip.BadGzipFile(f"the packed cache inflates past {MAX_CACHE_BYTES} bytes")
    return out


def _read(cache: Path) -> tuple[dict[str, list[dict]], dict[str, datetime]]:
    if not cache.exists():
        return {}, {}
    raw = cache.read_bytes()
    data = json.loads(_gunzip(raw) if raw[:2] == b"\x1f\x8b" else raw)
    times = {u: datetime.fromisoformat(t) for u, t in data.get("url_fetched", {}).items()}
    return dict(data.get("url_records", {})), times


def _write(cache: Path, records: dict[str, list[dict]], times: dict[str, datetime]) -> None:
    write_json_atomic(cache, {
        "url_fetched": {u: t.isoformat(timespec="seconds") for u, t in times.items()},
        "url_records": records,
    })


def fetch_urls(cache: Path, urls: Sequence[str], *, now: datetime | None = None,
               client: httpx.Client | None = None) -> Fetched:
    """Ask each URL due (never answered, or answered two hours ago or more), in order, until one fails."""
    now = now or datetime.now(UTC)
    records, times = _read(cache)
    due = [u for u in urls if u not in times or now - times[u] >= MIN_INTERVAL]
    own = client is None
    client = client or httpx.Client(timeout=60.0, headers={"User-Agent": USER_AGENT})
    failed: tuple[str, ...] = ()
    error: Exception | None = None
    answered: list[str] = []
    try:
        for url in due:
            try:
                resp = client.get(url)
                resp.raise_for_status()
                batch = resp.json()
                if not isinstance(batch, list) or not batch:
                    raise ValueError(f"CelesTrak returned no GP records for {url}")
            except Exception as exc:  # any failure ends the run: the next request would likely fail too
                log.warning("CelesTrak did not answer %s (%s); keeping the last good answer, asking nothing more", url, exc)
                failed, error = (url,), exc
                break
            records = {**records, url: batch}
            times = {**times, url: now}
            answered.append(url)
            _write(cache, records, times)
    finally:
        if own:
            client.close()
    return Fetched(records={u: records[u] for u in urls if u in records},
                   times={u: times[u] for u in urls if u in times}, failed=failed, error=error,
                   answered=tuple(answered))


def load(cache: Path, urls: Sequence[str]) -> Fetched:
    """The cached answers, asking nothing. A URL whose answer is two hours or more behind the newest has missed an
    update the others got (its fetch failed), so it counts as failed: its records are kept from before."""
    records, times = _read(cache)
    known = {u: times[u] for u in urls if u in times}
    newest = max(known.values(), default=None)
    lagging = tuple(u for u, t in known.items() if newest is not None and newest - t >= MIN_INTERVAL)
    return Fetched(records={u: records[u] for u in urls if u in records}, times=known, failed=lagging, error=None)


def seed(cache: Path, saved: Path) -> None:
    """Take saved group answers (``<group>.json``) into the cache, each answered at its file's modification time:
    for building files from downloads already made, without asking CelesTrak again."""
    records, times = _read(cache)
    for path in sorted(saved.glob("*.json")):
        batch = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(batch, list) or not batch:
            continue
        url = group_url(path.stem)
        records = {**records, url: batch}
        times = {**times, url: datetime.fromtimestamp(path.stat().st_mtime, UTC)}
    _write(cache, records, times)


def pack(cache: Path, out: Path) -> None:
    """The cache gzipped, for the feeds branch (a fresh runner restores it with ``unpack``)."""
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(gzip.compress(cache.read_bytes(), mtime=0))


def unpack(packed: Path, cache: Path) -> None:
    """Restore the cache from ``pack``'s file. None, or an empty one (a first run, with no feeds branch yet), leaves
    the cache as it is; a damaged one raises, so the run stops before asking CelesTrak anything again too soon."""
    if packed.exists() and packed.stat().st_size > 0:
        cache.parent.mkdir(parents=True, exist_ok=True)
        cache.write_bytes(_gunzip(packed.read_bytes()))
