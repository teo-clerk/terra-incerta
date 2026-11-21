"""A small in-process sliding-window rate limiter, keyed by client address.

Enough for a single-instance API. Behind a reverse proxy, run uvicorn with
``--proxy-headers --forwarded-allow-ips=<the proxy's address>`` (never ``*``) so the key is the visitor, not the
proxy; or rate-limit at the proxy instead. IPv6 clients are keyed by their /64, since one host controls a whole
/64. Memory is bounded: idle keys are swept once per window and the number of keys is capped (least recently
seen first out). The address is used only as an in-memory key and is never logged.
"""

from __future__ import annotations

import ipaddress
import time
from collections import OrderedDict, deque
from collections.abc import Callable
from threading import Lock


def client_key(host: str | None) -> str:
    """The bucket for a client address: the address itself, or its /64 for IPv6."""
    if not host:
        return "unknown"
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        return host
    if ip.version == 6:
        return str(ipaddress.ip_network(f"{ip}/64", strict=False))
    return str(ip)


class SlidingWindowLimiter:
    def __init__(self, limit: int, window_s: float, *, max_keys: int = 50_000,
                 clock: Callable[[], float] = time.monotonic) -> None:
        if limit < 1 or window_s <= 0 or max_keys < 1:
            raise ValueError("limit and max_keys must be ≥ 1 and the window positive")
        self.limit = limit
        self.window_s = window_s
        self.max_keys = max_keys
        self._clock = clock
        self._hits: OrderedDict[str, deque[float]] = OrderedDict()
        self._last_sweep = clock()
        self._lock = Lock()

    def __len__(self) -> int:
        return len(self._hits)

    def _sweep(self, now: float) -> None:
        for key in [k for k, v in self._hits.items() if not v or now - v[-1] >= self.window_s]:
            del self._hits[key]
        self._last_sweep = now

    def allow(self, key: str) -> tuple[bool, float]:
        """Whether one more request from ``key`` is allowed now, and seconds until the next slot if not."""
        now = self._clock()
        with self._lock:
            if now - self._last_sweep >= self.window_s:
                self._sweep(now)
            hits = self._hits.get(key)
            if hits is None:
                while len(self._hits) >= self.max_keys:
                    self._hits.popitem(last=False)
                hits = self._hits[key] = deque()
            self._hits.move_to_end(key)
            while hits and now - hits[0] >= self.window_s:
                hits.popleft()
            if len(hits) >= self.limit:
                return False, self.window_s - (now - hits[0])
            hits.append(now)
            return True, 0.0
