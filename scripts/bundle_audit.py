"""Fail if the browser bundle contains any credential: a key name from env.template, or a value from .env.

Anything shipped to the browser is public (doc 04 §6). Values are read from .env only if it exists locally and
are never printed; a hit reports the file and the key name.
"""

from __future__ import annotations

import sys
from pathlib import Path

ALLOWED_PUBLIC = {"EOATLAS_CORS_ORIGINS"}  # an origin list, not a secret; it never appears in the bundle anyway


def keys_and_values(template: Path, env: Path) -> tuple[set[str], dict[str, str]]:
    keys = {line.split("=", 1)[0].strip() for line in template.read_text().splitlines()
            if "=" in line and not line.lstrip().startswith("#")}
    values: dict[str, str] = {}
    if env.exists():
        for line in env.read_text().splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                k, v = line.split("=", 1)
                if v.strip() and len(v.strip()) >= 6:
                    values[k.strip()] = v.strip().strip("'\"")
    return keys - ALLOWED_PUBLIC, values


def main(dist: str = "web/dist", template: str = "env.template") -> int:
    keys, values = keys_and_values(Path(template), Path(template).with_name(".env"))
    hits = []
    for path in Path(dist).rglob("*"):
        if not path.is_file() or path.suffix not in {".js", ".html", ".css", ".json", ".map", ".txt"}:
            continue
        text = path.read_text(errors="ignore")
        hits += [f"{path}: key name {k}" for k in keys if k in text]
        hits += [f"{path}: the value of {k}" for k, v in values.items() if v in text]
    for hit in hits:
        print(f"LEAK {hit}", file=sys.stderr)
    print(f"bundle audit: {len(keys)} key names and {len(values)} local values checked, {len(hits)} found")
    return 1 if hits else 0


if __name__ == "__main__":
    raise SystemExit(main(*sys.argv[1:]))
