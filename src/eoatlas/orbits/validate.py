r"""SGP4 against Sentinel-1 restituted orbits, and the element age limit derived from it (P8-M3.2-3, doc 03 §4).

Public elements are propagated with SGP4 **backwards** from their epoch to the times of ESA's restituted
orbit state vectors (RESORB, 10 cm 2D RMS) over the previous days, and the position error is fitted as
:math:`e(t) \approx e_0 + \dot e\,t` against element age :math:`t`. Then
:math:`t^* = (\varepsilon W - e_0)/\dot e`.

Recorded deviation from doc 03 §4: the doc compares propagation *forward* over seven days. Forward truth
for today's elements arrives only as the orbit files are published (hours for RESORB), so the measured curve
uses backward propagation, which has the same error mechanism (mismodelled drag and resonance) and is
measurable today. A forward comparison is added as RESORB files for the coming days are published.
"""

from __future__ import annotations

import io
import json
import re
import zipfile
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from xml.etree import ElementTree

import httpx
import numpy as np

from eoatlas.orbits.frames import rtn_components, teme_to_ecef
from eoatlas.orbits.geometry import element_age_limit_days

STEP_RESORB = "https://step.esa.int/auxdata/orbits/Sentinel-1/RESORB/{sat}/{year:04d}/{month:02d}/"
USER_AGENT = "eoatlas-orbit-validation/0.1"
_NAME = re.compile(r"(S1[A-D])_OPER_AUX_RESORB_OPOD_(\d{8}T\d{6})_V(\d{8}T\d{6})_(\d{8}T\d{6})\.EOF\.zip")


@dataclass(frozen=True)
class StateVector:
    time: datetime
    r_km: np.ndarray
    v_km_s: np.ndarray


@dataclass(frozen=True)
class ErrorSample:
    age_days: float
    total_km: float
    radial_km: float
    along_km: float
    cross_km: float

    @property
    def horizontal_km(self) -> float:
        """What misplaces a drawn footprint: the along- and cross-track components."""
        return float(np.hypot(self.along_km, self.cross_km))


def _ts(text: str) -> datetime:
    return datetime.strptime(text, "%Y%m%dT%H%M%S").replace(tzinfo=UTC)


#: A RESORB zip is ~0.3 MB and its EOF ~2 MB; anything far larger is not an orbit file and is refused.
MAX_DOWNLOAD_BYTES = 20_000_000
MAX_UNZIPPED_BYTES = 50_000_000
ALLOWED_HOST = "step.esa.int"


def parse_eof(xml_bytes: bytes) -> list[StateVector]:
    """State vectors (Earth-fixed, km and km/s) of an ESA EOF orbit file.

    ``xml.etree`` resolves no external entities or DTDs, and Python 3.12's bundled expat (≥ 2.4.1) limits entity
    expansion, so a hostile file cannot reach the network or blow up memory through entities.
    """
    if b"<!DOCTYPE" in xml_bytes[:4096] or b"<!ENTITY" in xml_bytes:
        raise ValueError("an EOF orbit file has no DTD or entities; refusing this one")
    root = ElementTree.fromstring(xml_bytes)
    out = []
    for osv in root.iter("OSV"):
        utc = osv.findtext("UTC", "").removeprefix("UTC=")
        t = datetime.fromisoformat(utc).replace(tzinfo=UTC)
        r = np.array([float(osv.findtext(k)) for k in ("X", "Y", "Z")]) / 1000.0
        v = np.array([float(osv.findtext(k)) for k in ("VX", "VY", "VZ")]) / 1000.0
        out.append(StateVector(t, r, v))
    return out


def list_resorb(client: httpx.Client, sat: str, start: datetime, stop: datetime) -> list[tuple[str, datetime, datetime]]:
    """RESORB files for one satellite whose validity overlaps ``[start, stop]``, from the mirror's listings."""
    months = {(start.year, start.month), (stop.year, stop.month)}
    found: dict[str, tuple[str, datetime, datetime]] = {}
    for year, month in sorted(months):
        url = STEP_RESORB.format(sat=sat, year=year, month=month)
        resp = client.get(url)
        resp.raise_for_status()
        for match in _NAME.finditer(resp.text):
            v0, v1 = _ts(match.group(3)), _ts(match.group(4))
            if v1 >= start and v0 <= stop:
                file_url = url + match.group(0)
                if httpx.URL(file_url).host != ALLOWED_HOST:  # pragma: no cover - the template fixes the host
                    raise ValueError(f"refusing an orbit file outside {ALLOWED_HOST}: {file_url}")
                found[match.group(0)] = (file_url, v0, v1)
    return sorted(found.values(), key=lambda f: f[1])


def read_capped(client: httpx.Client, url: str, limit: int = MAX_DOWNLOAD_BYTES) -> bytes:
    """GET ``url`` streaming, refusing a body larger than ``limit`` bytes."""
    with client.stream("GET", url) as resp:
        resp.raise_for_status()
        chunks, total = [], 0
        for chunk in resp.iter_bytes():
            total += len(chunk)
            if total > limit:
                raise ValueError(f"{url}: more than {limit} bytes; not an orbit file")
            chunks.append(chunk)
    return b"".join(chunks)


def eof_from_zip(content: bytes, limit: int = MAX_UNZIPPED_BYTES) -> bytes:
    """The EOF member of a RESORB zip, refusing a member that would decompress beyond ``limit`` bytes."""
    with zipfile.ZipFile(io.BytesIO(content)) as zf:
        info = next(i for i in zf.infolist() if i.filename.endswith(".EOF"))
        if info.file_size > limit:
            raise ValueError(f"{info.filename}: {info.file_size} bytes unzipped; not an orbit file")
        with zf.open(info) as fh:
            data = fh.read(limit + 1)
        if len(data) > limit:
            raise ValueError(f"{info.filename}: decompresses beyond {limit} bytes")
        return data


def fetch_vectors(client: httpx.Client, url: str) -> list[StateVector]:
    return parse_eof(eof_from_zip(read_capped(client, url)))


def satrec_from_omm(omm: dict):
    """An SGP4 satellite record from a CelesTrak GP JSON (OMM) record; 6-digit catalogue numbers work."""
    from sgp4 import omm as omm_mod
    from sgp4.api import Satrec

    sat = Satrec()
    omm_mod.initialize(sat, {k: str(v) for k, v in omm.items()})
    return sat


def omm_epoch(omm: dict) -> datetime:
    return datetime.fromisoformat(omm["EPOCH"]).replace(tzinfo=UTC)


def errors_against(omm: dict, vectors: list[StateVector]) -> list[ErrorSample]:
    """SGP4 position error at every precise state vector, with element age (epoch minus time) in days."""
    from sgp4.api import jday

    sat = satrec_from_omm(omm)
    epoch = omm_epoch(omm)
    out = []
    for sv in vectors:
        t = sv.time
        jd, fr = jday(t.year, t.month, t.day, t.hour, t.minute, t.second + t.microsecond * 1e-6)
        code, r_teme, v_teme = sat.sgp4(jd, fr)
        if code != 0:
            continue
        r, _ = teme_to_ecef(np.array(r_teme), np.array(v_teme), t)
        err = r - sv.r_km
        radial, along, cross = rtn_components(err, sv.r_km, sv.v_km_s)
        out.append(ErrorSample(abs((epoch - t).total_seconds()) / 86400.0, float(np.linalg.norm(err)), radial, along, cross))
    return out


def fit_error_growth(samples: list[ErrorSample]) -> tuple[float, float]:
    """Least-squares :math:`e_0, \\dot e` of horizontal error against age (km, km/day)."""
    if len(samples) < 3:
        raise ValueError("need at least three error samples to fit a growth")
    age = np.array([s.age_days for s in samples])
    err = np.array([s.horizontal_km for s in samples])
    slope, intercept = np.polyfit(age, err, 1)
    return float(max(intercept, 0.0)), float(slope)


def fit_quadratic_growth(samples: list[ErrorSample]) -> tuple[float, float]:
    """Least-squares :math:`e_0, c` of :math:`e = e_0 + c\\,t^2`: drag mismodelling grows along-track error as t²."""
    age = np.array([s.age_days for s in samples])
    err = np.array([s.horizontal_km for s in samples])
    design = np.column_stack([np.ones_like(age), age**2])
    (e0, c), *_ = np.linalg.lstsq(design, err, rcond=None)
    return float(max(e0, 0.0)), float(max(c, 0.0))


def age_limit(model: dict, swath_km: float, epsilon: float) -> tuple[float, str]:
    """:math:`t^*` from the linear and the quadratic fits, whichever is sooner, never beyond the evidence.

    Returns the limit and what set it. A limit beyond the oldest measured age would be an extrapolation the
    measurement does not support, so the oldest measured age caps it.
    """
    tol = epsilon * swath_km
    candidates = {"linear fit": element_age_limit_days(model["e0_km"], max(model["growth_km_per_day"], 1e-9),
                                                       swath_km, epsilon)}
    if model.get("quad_c_km_per_day2", 0) > 0:
        e0q = model["quad_e0_km"]
        candidates["quadratic fit"] = 0.0 if e0q >= tol else float(np.sqrt((tol - e0q) / model["quad_c_km_per_day2"]))
    reason, value = min(candidates.items(), key=lambda kv: kv[1])
    cap = model.get("max_measured_age_days")
    if cap is not None and value > cap:
        return float(cap), "oldest measured age (no evidence beyond it)"
    return float(value), reason


def validate(omms: dict[str, dict], *, days: float = 7.0, files_per_day: int = 2,
             swath_km: float = 250.0, epsilon: float = 0.1) -> dict:
    """Measure the error curve for each Sentinel-1 satellite and derive :math:`t^*` (km, days)."""
    report: dict = {"method": "backward SGP4 propagation against ESA RESORB state vectors (step.esa.int mirror)",
                    "epsilon": epsilon, "swath_km": swath_km, "satellites": {}}
    with httpx.Client(timeout=60.0, headers={"User-Agent": USER_AGENT}, follow_redirects=True,
                      max_redirects=3) as client:
        for sat, omm in omms.items():
            epoch = omm_epoch(omm)
            files = list_resorb(client, sat, epoch - timedelta(days=days), epoch)
            chosen, last = [], None
            for f in files:  # thin to about ``files_per_day`` files per day
                if last is None or (f[1] - last).total_seconds() >= 86400.0 / files_per_day:
                    chosen.append(f)
                    last = f[1]
            samples: list[ErrorSample] = []
            for url, _, _ in chosen:
                vectors = fetch_vectors(client, url)
                samples += errors_against(omm, vectors[:: max(1, len(vectors) // 6)])
            e0, growth = fit_error_growth(samples)
            qe0, qc = fit_quadratic_growth(samples)
            model = {"e0_km": e0, "growth_km_per_day": growth, "quad_e0_km": qe0, "quad_c_km_per_day2": qc,
                     "max_measured_age_days": max(s.age_days for s in samples)}
            limit, reason = age_limit(model, swath_km, epsilon)
            report["satellites"][sat] = {
                "element_epoch": omm["EPOCH"], "files": [u for u, _, _ in chosen], **model,
                "age_limit_days": limit, "age_limit_set_by": reason,
                "samples": [s.__dict__ | {"horizontal_km": s.horizontal_km} for s in samples],
            }
    sats = list(report["satellites"].values())
    # The worse satellite sets the fleet's model; the shortest measured window caps every limit.
    report["fleet_model"] = {
        "e0_km": max(v["e0_km"] for v in sats), "growth_km_per_day": max(v["growth_km_per_day"] for v in sats),
        "quad_e0_km": max(v["quad_e0_km"] for v in sats), "quad_c_km_per_day2": max(v["quad_c_km_per_day2"] for v in sats),
        "max_measured_age_days": min(v["max_measured_age_days"] for v in sats),
    }
    report["measured"] = datetime.now(UTC).isoformat(timespec="seconds")
    return report


def save(report: dict, path: Path | str) -> None:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(report, indent=2), encoding="utf-8")
