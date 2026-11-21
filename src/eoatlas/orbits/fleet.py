"""The fleet as it is today (SOURCES.md §3, verified 2026-11-13) and what each instrument images.

Two groups: the Copernicus Sentinels, and the partner satellites (NASA, NOAA, USGS) whose data make the page's
daily layers. Status is stated, never assumed: a satellite that ended operations is listed so the page can say so,
and its footprint is never drawn. Swath numbers marked ``verify`` are not yet confirmed against a handbook.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Literal

Status = Literal["operational", "extension", "commissioning", "ended"]
Group = Literal["copernicus", "partner"]
#: What the instrument measures, as the departures board prints it: OPTICAL, RADAR, ATMOS., ALTIM.
Sees = Literal["optical", "radar", "atmosphere", "altimetry"]


@dataclass(frozen=True)
class Swath:
    """``nadir``: centred on the ground track; ``side``: between two incidence angles on one side."""

    kind: Literal["nadir", "side", "track"]
    width_km: float | None = None
    near_incidence_deg: float | None = None
    far_incidence_deg: float | None = None
    look: Literal["right", "left"] | None = None
    instrument: str = ""
    verified: bool = True
    #: A passive optical instrument images only the sunlit part of its orbit; a radar images day and night.
    daylight_only: bool = False
    sees: Sees = "optical"


@dataclass(frozen=True)
class Satellite:
    norad: int
    name: str
    mission: str
    status: Status
    swath: Swath
    note: str = ""
    group: Group = "copernicus"

    @property
    def draws_footprint(self) -> bool:
        return self.status in ("operational", "extension")

    def to_dict(self) -> dict:
        return {**asdict(self), "draws_footprint": self.draws_footprint}


S1_IW = Swath("side", 250.0, 29.1, 46.0, "right", "C-SAR IW", sees="radar")
S2_MSI = Swath("nadir", 290.0, instrument="MSI", daylight_only=True)
S3_OLCI = Swath("nadir", 1270.0, instrument="OLCI", verified=False, daylight_only=True)
S5P_TROPOMI = Swath("nadir", 2600.0, instrument="TROPOMI", verified=False, daylight_only=True, sees="atmosphere")
ALTIMETER = Swath("track", instrument="Poseidon-4 radar altimeter (nadir track only)", sees="altimetry")
# Partners: swaths from USGS (Landsat, 185 km), NOAA JPSS (VIIRS, 3,040 km) and NASA (MODIS, 2,330 km). VIIRS and
# MODIS also see heat at night; their pictures on this page are daylight ones, hence daylight_only.
OLI = Swath("nadir", 185.0, instrument="OLI", daylight_only=True)
OLI2 = Swath("nadir", 185.0, instrument="OLI-2", daylight_only=True)
VIIRS = Swath("nadir", 3040.0, instrument="VIIRS", daylight_only=True)
MODIS = Swath("nadir", 2330.0, instrument="MODIS", daylight_only=True)

FLEET: tuple[Satellite, ...] = (
    Satellite(39634, "Sentinel-1A", "Sentinel-1", "ended", S1_IW, "Ended operations 29 June 2026"),
    Satellite(62261, "Sentinel-1C", "Sentinel-1", "operational", S1_IW),
    Satellite(66315, "Sentinel-1D", "Sentinel-1", "operational", S1_IW),
    Satellite(40697, "Sentinel-2A", "Sentinel-2", "extension", S2_MSI, "Extension campaign until 31 December 2026"),
    Satellite(42063, "Sentinel-2B", "Sentinel-2", "operational", S2_MSI),
    Satellite(60989, "Sentinel-2C", "Sentinel-2", "operational", S2_MSI),
    Satellite(41335, "Sentinel-3A", "Sentinel-3", "operational", S3_OLCI),
    Satellite(43437, "Sentinel-3B", "Sentinel-3", "operational", S3_OLCI),
    Satellite(100690, "Sentinel-3C", "Sentinel-3", "commissioning", S3_OLCI, "In commissioning since September 2026"),
    Satellite(42969, "Sentinel-5P", "Sentinel-5P", "operational", S5P_TROPOMI),
    Satellite(46984, "Sentinel-6A Michael Freilich", "Sentinel-6", "operational", ALTIMETER),
    Satellite(66514, "Sentinel-6B", "Sentinel-6", "commissioning", ALTIMETER, "Tandem cross-calibration with 6A"),
    Satellite(39084, "Landsat 8", "Landsat", "operational", OLI, group="partner"),
    Satellite(49260, "Landsat 9", "Landsat", "operational", OLI2, group="partner"),
    Satellite(43013, "NOAA-20", "JPSS", "operational", VIIRS, group="partner"),
    Satellite(54234, "NOAA-21", "JPSS", "operational", VIIRS, group="partner"),
    Satellite(37849, "Suomi NPP", "JPSS", "ended", VIIRS,
              "NASA and NOAA scheduled its data to stop on 2 November 2026; NOAA-21 and NOAA-20 carry on", group="partner"),
    Satellite(25994, "Terra", "Terra", "extension", MODIS,
              "Drifting since 2020, crossing the equator earlier each year; end of science projected February 2027",
              group="partner"),
    Satellite(27424, "Aqua", "Aqua", "extension", MODIS,
              "Drifting since December 2021; end of science projected September 2027", group="partner"),
)
BY_NORAD = {s.norad: s for s in FLEET}
