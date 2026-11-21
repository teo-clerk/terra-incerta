r"""Kepler geometry, swath rates, the element age limit and InSAR conversions (doc 03 §2-6).

Reference numbers are the doc's and carry its ``(verify against the mission handbook)`` marker until
``SOURCES.md`` confirms them.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Final

#: Earth gravitational parameter, km³ s⁻² (doc 03 §1).
MU_EARTH: Final[float] = 398_600.4418
#: Earth equatorial radius, km (WGS84).
R_EARTH: Final[float] = 6378.137
#: Equatorial circumference, km, as rounded in doc 03 §3.
EQUATOR_KM: Final[float] = 40_075.0
SECONDS_PER_DAY: Final[float] = 86_400.0


@dataclass(frozen=True)
class Mission:
    """The handbook numbers a footprint is drawn from."""

    name: str
    altitude_km: float
    swath_km: float
    wavelength_m: float | None = None
    near_incidence_deg: float | None = None
    far_incidence_deg: float | None = None
    right_looking: bool = False


SENTINEL_2: Final = Mission("Sentinel-2", altitude_km=786.0, swath_km=290.0)
SENTINEL_1_IW: Final = Mission(
    "Sentinel-1 IW", altitude_km=693.0, swath_km=250.0, wavelength_m=0.0555,
    near_incidence_deg=29.1, far_incidence_deg=46.0, right_looking=True,
)


def period_s(altitude_km: float) -> float:
    r"""Circular-orbit period :math:`T = 2\pi\sqrt{a^3/\mu}` with :math:`a = R + h` (doc 03 §2)."""
    a = R_EARTH + altitude_km
    return 2.0 * math.pi * math.sqrt(a**3 / MU_EARTH)


def orbits_per_day(altitude_km: float) -> float:
    return SECONDS_PER_DAY / period_s(altitude_km)


def orbital_speed_km_s(altitude_km: float) -> float:
    return math.sqrt(MU_EARTH / (R_EARTH + altitude_km))


def ground_speed_km_s(altitude_km: float) -> float:
    r"""Sub-satellite speed :math:`v_g = vR/a`, ignoring Earth rotation (doc 03 §3)."""
    return orbital_speed_km_s(altitude_km) * R_EARTH / (R_EARTH + altitude_km)


def swath_area_rate_km2_s(altitude_km: float, swath_km: float) -> float:
    return swath_km * ground_speed_km_s(altitude_km)


def equatorial_track_spacing_km(altitude_km: float) -> float:
    return EQUATOR_KM / orbits_per_day(altitude_km)


def revisit_days(altitude_km: float, swath_km: float) -> float:
    """Days for one satellite's swath to fill the gap between consecutive ground tracks (doc 03 §3)."""
    return equatorial_track_spacing_km(altitude_km) / swath_km


def element_age_limit_days(e0_km: float, growth_km_per_day: float, swath_km: float, epsilon: float = 0.1) -> float:
    r"""The age beyond which a drawn footprint misleads: :math:`t^* = (\varepsilon W - e_0)/\dot e` (doc 03 §4).

    Returns 0 when even fresh elements already exceed the tolerance: the footprint is never drawn.
    """
    if growth_km_per_day <= 0:
        raise ValueError("error growth must be positive; fit it from the precise-orbit comparison")
    if not 0 < epsilon <= 1:
        raise ValueError(f"tolerance fraction must lie in (0, 1], got {epsilon}")
    return max(0.0, (epsilon * swath_km - e0_km) / growth_km_per_day)


def along_track_timing_error_s(error_km: float, altitude_km: float) -> float:
    """An along-track position error expressed as a timing error, :math:`\\Delta t = e / v_g` (doc 03 §4)."""
    return error_km / ground_speed_km_s(altitude_km)


def fringe_displacement_m(wavelength_m: float) -> float:
    r"""Line-of-sight range change per :math:`2\pi` of interferometric phase: :math:`\lambda/2` (doc 03 §6)."""
    return wavelength_m / 2.0


def fringes(displacement_m: float, wavelength_m: float) -> float:
    return displacement_m / fringe_displacement_m(wavelength_m)


def los_from_vertical(vertical: float, incidence_deg: float) -> float:
    r"""Line-of-sight projection of a purely vertical motion: :math:`d_{LOS} = d_U\cos\theta` (doc 03 §6)."""
    return vertical * math.cos(math.radians(incidence_deg))


def vertical_from_los(los: float, incidence_deg: float) -> float:
    """Inverse of :func:`los_from_vertical`; valid **only** if the motion is purely vertical (doc 10 B7)."""
    return los / math.cos(math.radians(incidence_deg))


def look_angle_from_incidence_deg(incidence_deg: float, altitude_km: float) -> float:
    r"""Off-nadir look angle for a ground incidence angle on a spherical Earth.

    Sine rule in the Earth-centre / satellite / target triangle: :math:`\sin\gamma = (R/a)\sin\theta`.
    """
    return math.degrees(math.asin(R_EARTH / (R_EARTH + altitude_km) * math.sin(math.radians(incidence_deg))))


def ground_range_from_incidence_km(incidence_deg: float, altitude_km: float) -> float:
    r"""Great-circle distance from nadir to the point seen at incidence :math:`\theta` (spherical Earth).

    The Earth-central angle is :math:`\beta = \theta - \gamma`, and the ground range :math:`R\beta`.
    A flat-Earth :math:`h\tan\theta` overstates it (doc 03 §4, Exercise 3).
    """
    gamma = math.radians(look_angle_from_incidence_deg(incidence_deg, altitude_km))
    return R_EARTH * (math.radians(incidence_deg) - gamma)


def side_looking_swath_km(mission: Mission) -> tuple[float, float]:
    """Near and far ground ranges from nadir of a side-looking swath (spherical geometry)."""
    if mission.near_incidence_deg is None or mission.far_incidence_deg is None:
        raise ValueError(f"{mission.name} is not side-looking")
    return (
        ground_range_from_incidence_km(mission.near_incidence_deg, mission.altitude_km),
        ground_range_from_incidence_km(mission.far_incidence_deg, mission.altitude_km),
    )
