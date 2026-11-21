"""The observatory API (doc 08 §5): the same answers as the static site, plus what needs a server.

Every response is the envelope ``{success, data, error, meta}``. Coordinates are validated at the boundary and
rounded to 0.01° (about 1 km) before they are used or logged; no client address is ever logged. Sections the
server cannot support with evidence abstain, with the reason, exactly as the browser does.

Run: ``uvicorn eoatlas.api.app:app`` (settings from ``EOATLAS_*`` environment variables, see env.template).
"""

from __future__ import annotations

import json
import logging
from datetime import UTC, datetime
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal

from fastapi import FastAPI, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, model_validator
from starlette.exceptions import HTTPException as StarletteHTTPException

from eoatlas.api.ratelimit import SlidingWindowLimiter, client_key

log = logging.getLogger("eoatlas.api")

COORD_DECIMALS = 2


class Settings(BaseModel):
    model_config = ConfigDict(frozen=True)
    elements_path: Path = Path("web/public/data/elements.json")
    layers_path: Path = Path("web/public/data/layers.json")
    cors_origins: tuple[str, ...] = ()
    rate_limit: int = Field(60, ge=1)
    rate_window_s: float = Field(60.0, gt=0)
    docs_enabled: bool = False

    @model_validator(mode="after")
    def _no_wildcard(self) -> Settings:
        if "*" in self.cors_origins:
            raise ValueError("CORS origins must be listed explicitly; '*' is refused")
        return self

    @classmethod
    def from_env(cls) -> Settings:
        import os

        origins = tuple(o.strip() for o in os.environ.get("EOATLAS_CORS_ORIGINS", "").split(",") if o.strip())
        return cls(
            elements_path=Path(os.environ.get("EOATLAS_ELEMENTS", "web/public/data/elements.json")),
            layers_path=Path(os.environ.get("EOATLAS_LAYERS", "web/public/data/layers.json")),
            cors_origins=origins,
            rate_limit=int(os.environ.get("EOATLAS_RATE_LIMIT", "60")),
            docs_enabled=os.environ.get("EOATLAS_API_DOCS", "") == "1",
        )


class Section(BaseModel):
    key: str
    title: str
    value: str | None = None
    detail: str | None = None
    origin: Literal["official", "own-model", "forecast"]
    source: str
    dataDate: str | None = None  # the browser's field name
    abstained: bool
    reason: str | None = None


def envelope(data: Any = None, *, error: str | None = None, status: int = 200, meta: dict | None = None) -> JSONResponse:
    body = {"success": error is None, "data": data, "error": error, "meta": meta or {}}
    return JSONResponse(body, status_code=status)


def round_coord(value: float) -> float:
    return round(value, COORD_DECIMALS)


def _read_json(path: Path) -> dict:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError as exc:
        raise StarletteHTTPException(503, f"{path.name} has not been published on this server") from exc


def dossier_sections(lat: float, lon: float) -> list[Section]:
    """What the server can say about a place today. Until the store and models exist, it abstains."""
    del lat, lon  # used once a store is attached; the rounded values are what is logged
    return [
        Section(key="similar", title="Places like this", origin="own-model", source="embedding search", abstained=True,
                reason="Not enough evidence here yet: the embedding store has not been built from the AlphaEarth export."),
        Section(key="habitat", title="Habitat suitability", origin="own-model", source="presence-only habitat model",
                abstained=True, reason="No habitat model has passed its evaluation yet, so none is shown."),
        Section(key="landcover", title="Land cover", origin="official", source="ESA WorldCover 2021", dataDate="2021-12-31",
                abstained=True, reason="Per-pixel land cover is not served yet; switch on the WorldCover layer to see it."),
    ]


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings.from_env()
    app = FastAPI(title="eoatlas observatory API", version="0.1.0", redoc_url=None,
                  docs_url="/docs" if settings.docs_enabled else None,
                  openapi_url="/openapi.json" if settings.docs_enabled else None)
    limiter = SlidingWindowLimiter(settings.rate_limit, settings.rate_window_s)

    if settings.cors_origins:
        app.add_middleware(CORSMiddleware, allow_origins=list(settings.cors_origins), allow_methods=["GET"],
                           allow_headers=[], allow_credentials=False, max_age=600)

    @app.middleware("http")
    async def guard(request: Request, call_next):
        allowed, retry = limiter.allow(client_key(request.client.host if request.client else None))
        if not allowed:
            response = envelope(error="rate limit exceeded", status=429, meta={"retry_after_s": round(retry, 1)})
            response.headers["Retry-After"] = str(max(1, int(retry)))
        else:
            response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Cache-Control"] = response.headers.get("Cache-Control", "no-store")
        return response

    @app.exception_handler(StarletteHTTPException)
    async def http_error(_: Request, exc: StarletteHTTPException) -> JSONResponse:
        return envelope(error=str(exc.detail), status=exc.status_code)

    @app.exception_handler(RequestValidationError)
    async def validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
        fields = sorted({".".join(str(p) for p in e["loc"][1:]) for e in exc.errors()})
        return envelope(error=f"invalid parameters: {', '.join(fields)}", status=422)

    @app.get("/health")
    def health() -> JSONResponse:
        return envelope({"status": "ok", "time": datetime.now(UTC).isoformat(timespec="seconds")})

    @app.get("/elements")
    def elements() -> JSONResponse:
        payload = _read_json(settings.elements_path)
        return envelope(payload, meta={"fetched": payload.get("fetched"), "generated": payload.get("generated")})

    @app.get("/layers")
    def layers() -> JSONResponse:
        return envelope(_read_json(settings.layers_path))

    @app.get("/dossier")
    def dossier(lat: float = Query(..., ge=-90, le=90), lon: float = Query(..., ge=-180, le=180)) -> JSONResponse:
        lat_r, lon_r = round_coord(lat), round_coord(lon)
        log.info("dossier lat=%.2f lon=%.2f", lat_r, lon_r)
        sections = [s.model_dump() for s in dossier_sections(lat_r, lon_r)]
        return envelope({"lat": lat_r, "lon": lon_r, "sections": sections})

    @app.get("/search")
    def search(lat: float = Query(..., ge=-90, le=90), lon: float = Query(..., ge=-180, le=180),
               k: int = Query(20, ge=1, le=100)) -> JSONResponse:
        lat_r, lon_r = round_coord(lat), round_coord(lon)
        log.info("search lat=%.2f lon=%.2f k=%d", lat_r, lon_r, k)
        return envelope({"lat": lat_r, "lon": lon_r, "k": k, "matches": [], "abstained": True,
                         "reason": "Not enough evidence here yet: no embedding store is attached to this server."})

    return app


@lru_cache(maxsize=1)
def _default_app() -> FastAPI:  # pragma: no cover - the uvicorn entry point
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(message)s")
    return create_app()


def __getattr__(name: str) -> FastAPI:  # pragma: no cover - lazy ``app`` so importing the module reads no env
    if name == "app":
        return _default_app()
    raise AttributeError(name)
