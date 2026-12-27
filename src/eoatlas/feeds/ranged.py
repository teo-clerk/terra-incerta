"""A large Parquet file on a web server, read by byte range: only its footer and the columns asked for travel (the
combined Copernicus EMS file is 5.8 GB, the attributes a run needs under 2 MB). Every range is of one version of the
file (If-Match on its ETag), so a file replaced halfway through a run is refused and never read as a mix of two."""

from __future__ import annotations

import io

import httpx
import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.parquet as pq

from eoatlas.feeds import outside as od


class RangedFile(io.RawIOBase):
    """Read-only and seekable. Reading past ``max_bytes`` in all is refused, so a changed layout cannot download the
    whole file."""

    def __init__(self, client: httpx.Client, url: str, *, max_bytes: int) -> None:
        super().__init__()
        head = client.head(url, headers={"Accept-Encoding": "identity"})
        head.raise_for_status()
        size, etag = head.headers.get("content-length", ""), head.headers.get("etag", "")
        if not size.isdigit() or not etag or etag.startswith("W/"):
            raise ValueError(f"{url} gives no size or no strong ETag to read it by range")
        self._client, self._url, self._etag, self._max = client, url, etag, max_bytes
        self.size, self.got, self._at = int(size), 0, 0

    def readable(self) -> bool:
        return True

    def seekable(self) -> bool:
        return True

    def tell(self) -> int:
        return self._at

    def seek(self, offset: int, whence: int = io.SEEK_SET) -> int:
        base = {io.SEEK_SET: 0, io.SEEK_CUR: self._at, io.SEEK_END: self.size}[whence]
        self._at = max(0, base + offset)
        return self._at

    def read(self, size: int = -1) -> bytes:
        left = max(0, self.size - self._at)
        n = left if size is None or size < 0 else min(size, left)
        if n == 0:
            return b""
        if self.got + n > self._max:
            raise od.TooLarge(f"{self._url}: this run would read more than {self._max} bytes of it")
        body = od.fetch_capped(self._client, self._url, max_bytes=n, expect_range=(self._at, self._at + n - 1),
                               headers={"If-Match": self._etag, "Accept-Encoding": "identity"})
        if len(body) != n:
            raise od.NotTheRange(f"{self._url} sent {len(body)} bytes of the {n} asked for")
        self._at += n
        self.got += n
        return body


def read_columns(client: httpx.Client, url: str, columns: list[str], where: pc.Expression, *, max_bytes: int) -> pa.Table:
    """The rows of a remote Parquet file that match ``where``, with ``columns`` only. Row groups whose statistics rule
    the condition out are not read."""
    with RangedFile(client, url, max_bytes=max_bytes) as f:
        return pq.read_table(pa.PythonFile(f, mode="r"), columns=columns, filters=where, pre_buffer=True)
