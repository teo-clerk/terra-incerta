r"""TEME to Earth-fixed, and the radial / along-track / cross-track decomposition of an error.

SGP4 returns positions in TEME; precise orbit files give ITRF. TEME → PEF is a rotation about z by the
Greenwich mean sidereal time (IAU-82, Vallado 2006 eq. 3-47); PEF → ITRF adds polar motion, a correction of
order 10 m that is ignored here because the quantity under test is kilometres.
"""

from __future__ import annotations

import math
from datetime import UTC, datetime

import numpy as np

OMEGA_EARTH = 7.292115146706979e-5  # rad s⁻¹


def julian_date(t: datetime) -> float:
    if t.tzinfo is None:
        raise ValueError("times must be timezone-aware UTC")
    t = t.astimezone(UTC)
    return 2440587.5 + t.timestamp() / 86400.0


def gmst_rad(jd_ut1: float) -> float:
    """Greenwich mean sidereal time, IAU-82 (UT1 ≈ UTC is good to 0.9 s, ~0.4 km at the equator; ignored)."""
    t = (jd_ut1 - 2451545.0) / 36525.0
    seconds = 67310.54841 + (876600.0 * 3600 + 8640184.812866) * t + 0.093104 * t**2 - 6.2e-6 * t**3
    return math.radians((seconds % 86400.0) / 240.0)


def teme_to_ecef(r_teme: np.ndarray, v_teme: np.ndarray, t: datetime) -> tuple[np.ndarray, np.ndarray]:
    """Rotate a TEME state (km, km/s) into the Earth-fixed frame (PEF ≈ ITRF)."""
    theta = gmst_rad(julian_date(t))
    c, s = math.cos(theta), math.sin(theta)
    rot = np.array([[c, s, 0.0], [-s, c, 0.0], [0.0, 0.0, 1.0]])
    r = rot @ np.asarray(r_teme, dtype=np.float64)
    v = rot @ np.asarray(v_teme, dtype=np.float64) - np.cross([0.0, 0.0, OMEGA_EARTH], r)
    return r, v


def rtn_components(error: np.ndarray, r_ref: np.ndarray, v_ref: np.ndarray) -> tuple[float, float, float]:
    """Radial, along-track and cross-track components of a position error, in the reference orbit's frame."""
    radial = r_ref / np.linalg.norm(r_ref)
    normal = np.cross(r_ref, v_ref)
    normal /= np.linalg.norm(normal)
    along = np.cross(normal, radial)
    return float(error @ radial), float(error @ along), float(error @ normal)
