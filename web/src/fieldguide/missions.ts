// The field guide's words: one entry per mission, written for a stranger first (two sentences) and for an expert one
// tap deeper. Numbers that the elements give (height, speed, period) are computed live in facts.ts, not written
// here; what is written here is what the instrument is and how it measures.

import type { SatelliteRecord } from "../lib/types";

export interface Mission {
  key: string;
  /** "Radar", "Camera", …: the one word the satellite list shows. */
  kindWord: string;
  /** The card's kicker: what kind of instrument, and whose. */
  kicker: string;
  plain: string;
  goodFor: string[];
  instrument: string;
  howItWorks: string[];
  /** Registry layers made from this mission's data, switched on by "See what it sees". */
  seesLayers: string[];
  links: { label: string; url: string }[];
}

export const MISSIONS: Record<string, Mission> = {
  "Sentinel-1": {
    key: "Sentinel-1",
    kindWord: "Radar",
    kicker: "Radar imager · Copernicus",
    plain: "A radar that lights the ground with its own microwaves and records the echo. It sees through cloud and in the dark, day after day.",
    goodFor: ["Floods under cloud", "Sea ice and icebergs", "Oil spills and ships", "Ground rising or sinking"],
    instrument: "C-SAR: a synthetic-aperture radar at 5.405 GHz, a wavelength of 5.55 cm, looking sideways at 29–46° from vertical.",
    howItWorks: [
      "Microwaves 5.5 cm long pass through cloud droplets, so the radar sees the ground whatever the weather, and since it brings its own light it works at night too.",
      "Calm water is a mirror: it bounces the pulse away from the satellite, so floods and oil slicks look black. Rough sea, buildings and forests send part of it back and look bright.",
      "Comparing the phase of two echoes from the same orbit twelve days apart (interferometry) measures how far the ground moved along the line of sight, to millimetres: one colour cycle in the fringes is 2.8 cm.",
      "It looks to one side, never straight down, so its 250 km strip lies beside the dashed track you see on the globe, not under it.",
    ],
    seesLayers: ["worldcover_2021"],
    links: [{ label: "Sentinel-1 on Copernicus SentiWiki", url: "https://sentiwiki.copernicus.eu/web/s1-mission" }],
  },
  "Sentinel-2": {
    key: "Sentinel-2",
    kindWord: "Camera",
    kicker: "Multispectral camera · Copernicus",
    plain: "A camera that sees thirteen colours of sunlight, four of them sharp to 10 m. Enough to see a football pitch, but not a car.",
    goodFor: ["Crops and forests", "Burn scars", "Coastlines and rivers", "Cities growing"],
    instrument: "MSI: a push-broom imager with 13 bands from blue (443 nm) to shortwave infrared (2,190 nm), at 10, 20 and 60 m.",
    howItWorks: [
      "Healthy leaves reflect near-infrared light strongly and absorb red, so comparing the two bands maps how green a field is long before the change shows in a normal photo.",
      "Shortwave-infrared bands see through smoke and pick out burnt ground and wet soil; the three 'red-edge' bands follow the narrow slope where chlorophyll stops absorbing.",
      "It needs sunlight and a clear sky. Each satellite crosses the equator at 10:30 local time, every pass, which keeps shadows comparable from one year to the next.",
      "One satellite sees each place every 10 days; two flying half an orbit apart halve that to 5 days at the equator, more often at higher latitudes where the strips overlap.",
    ],
    seesLayers: ["s2_cloudless_2016"],
    links: [{ label: "Sentinel-2 on Copernicus SentiWiki", url: "https://sentiwiki.copernicus.eu/web/s2-mission" }],
  },
  "Sentinel-3": {
    key: "Sentinel-3",
    kindWord: "Wide camera",
    kicker: "Ocean and land colour · Copernicus",
    plain: "A wide-angle watcher of oceans and land. It sees the colour of the sea, takes the temperature of the surface and measures the height of the waves.",
    goodFor: ["Algae blooms", "Sea and land temperature", "Wildfires", "Sea level"],
    instrument: "OLCI: an ocean and land colour imager with 21 bands at 300 m across a 1,270 km strip, alongside a thermal radiometer (SLSTR) and a radar altimeter.",
    howItWorks: [
      "The colour of the sea is mostly the colour of what floats in it: chlorophyll in plankton makes it greener, sediment browner. OLCI's 21 narrow bands separate them.",
      "Its thermal radiometer reads the infrared glow of the surface, so it maps sea temperature to a fraction of a degree and spots fires by their heat.",
      "A strip 1,270 km wide means each satellite covers almost the whole Earth every two days, at 300 m: coarser than Sentinel-2, much more often.",
    ],
    seesLayers: [],
    links: [{ label: "Sentinel-3 on Copernicus SentiWiki", url: "https://sentiwiki.copernicus.eu/web/s3-mission" }],
  },
  "Sentinel-5P": {
    key: "Sentinel-5P",
    kindWord: "Air",
    kicker: "Air-quality spectrometer · Copernicus",
    plain: "It does not take pictures: it splits sunlight into its colours to measure the gases in the air. From city traffic fumes to volcanic plumes, every day, everywhere.",
    goodFor: ["Nitrogen dioxide from traffic", "Volcanic sulphur dioxide", "Methane leaks", "Ozone"],
    instrument: "TROPOMI: an imaging spectrometer from ultraviolet to shortwave infrared (270–2,385 nm), with pixels of 5.5 × 3.5 km across a 2,600 km strip.",
    howItWorks: [
      "Each gas absorbs its own narrow set of colours. Sunlight that has crossed the atmosphere twice arrives with those colours dimmed, and how much they are dimmed says how much gas was in the way.",
      "Its 2,600 km strip is wider than the gap between neighbouring orbits, so it covers the whole sunlit Earth every day, crossing the equator at 13:30 local time.",
      "It measures a column, all the gas between the satellite and the ground, not the air at street level; turning one into the other needs a model of how the gas is spread with height.",
    ],
    seesLayers: [],
    links: [{ label: "Sentinel-5P on Copernicus SentiWiki", url: "https://sentiwiki.copernicus.eu/web/s5p-mission" }],
  },
  "Sentinel-6": {
    key: "Sentinel-6",
    kindWord: "Sea height",
    kicker: "Sea-level altimeter · Copernicus",
    plain: "A radar that points straight down and times its echo to measure the height of the sea surface to a few centimetres. It carries on the record of sea level begun in 1992.",
    goodFor: ["Sea-level rise", "Ocean currents and eddies", "El Niño", "Wave height"],
    instrument: "Poseidon-4: a radar altimeter at two frequencies (13.6 and 5.4 GHz), with a microwave radiometer that corrects for water vapour.",
    howItWorks: [
      "The height of the sea is the satellite's own height minus the distance its echo travelled, so the orbit must be known to about a centimetre: it carries GNSS and DORIS receivers for that.",
      "Water vapour and the ionosphere slow the pulse down; two frequencies and a radiometer measure those delays and take them out.",
      "It is not sun-synchronous: tilted 66°, its orbit drifts against the Sun so tides are not sampled at the same hour every time. It repeats the same tracks every 10 days, the same ones flown since 1992.",
      "It draws no image strip on the globe, only its track: the altimeter sees a few kilometres straight below.",
    ],
    seesLayers: [],
    links: [{ label: "Sentinel-6 at EUMETSAT", url: "https://www.eumetsat.int/sentinel-6" }],
  },
  Landsat: {
    key: "Landsat",
    kindWord: "Camera",
    kicker: "Multispectral camera · USGS and NASA",
    plain: "The longest-running record of the land from space, unbroken since 1972. Its pictures are sharp to 30 m, and a second camera measures how warm the ground is.",
    goodFor: ["Fifty years of change", "Water use and crops", "Glaciers", "City heat"],
    instrument: "OLI and OLI-2: push-broom imagers with 9 bands from 433 nm (coastal blue) to 2,290 nm (shortwave infrared) at 30 m, and a 15 m black-and-white band; TIRS and TIRS-2 measure two thermal bands (10.6–12.5 µm) at 100 m.",
    howItWorks: [
      "Landsat 8 and 9 fly the same 705 km orbit eight days apart: each repeats its path every 16 days, so together they see every place every 8 days.",
      "Its 185 km strip is narrower than Sentinel-2's, but the thermal bands are something Sentinel-2 lacks: irrigated fields stay cool, city blocks hold the heat, and both show up.",
      "Every scene back to 1972 is calibrated against the ones before it and free to download since 2008, which is how decades of forest loss and glacier retreat are measured.",
      "Like any camera it needs sunlight and a clear sky; it crosses the equator at about 10:00 local time.",
    ],
    seesLayers: [],
    links: [{ label: "Landsat missions at USGS", url: "https://www.usgs.gov/landsat-missions" }],
  },
  JPSS: {
    key: "JPSS",
    kindWord: "Wide camera",
    kicker: "Weather satellite camera · NOAA and NASA",
    plain: "A camera that sweeps a strip 3,000 km wide, so it photographs the whole planet every day. The daily picture of Earth on this page is stitched from its passes.",
    goodFor: ["Clouds and storms", "Fires, day and night", "Smoke and dust", "Snow and sea ice"],
    instrument: "VIIRS: a scanning radiometer with 22 bands from 412 nm to 12 µm, at 375 m and 750 m, plus a Day/Night Band sensitive enough to see city lights and moonlit clouds.",
    howItWorks: [
      "A mirror sweeps from side to side across a 3,040 km strip; with about 14 orbits a day the strips overlap, leaving no gaps even at the equator.",
      "Its 375 m thermal bands pick out fires much smaller than a pixel, by day and by night: that is where satellite fire maps come from.",
      "The same satellites carry sounders (CrIS and ATMS) whose temperature and moisture profiles feed weather forecasts.",
      "NOAA-20 and NOAA-21 share one orbit half a revolution apart, crossing the equator at about 13:30 local time. Suomi NPP, the first of the series (2011), was scheduled to stop delivering data on 2 November 2026.",
    ],
    seesLayers: ["viirs_true_colour"],
    links: [{ label: "Joint Polar Satellite System at NOAA", url: "https://www.nesdis.noaa.gov/our-satellites/currently-flying/joint-polar-satellite-system" }],
  },
  Terra: {
    key: "Terra",
    kindWord: "Wide camera",
    kicker: "Earth-science satellite · NASA",
    plain: "Launched in 1999, it has photographed the whole planet every one to two days for a quarter of a century. Its fuel is nearly spent, and its science is projected to end in February 2027.",
    goodFor: ["A 25-year record", "Snow cover", "Fires", "Haze and clouds"],
    instrument: "MODIS: 36 bands from 405 nm to 14.4 µm at 250 m, 500 m and 1 km across a 2,330 km strip. Terra also carries ASTER, MISR, CERES and MOPITT.",
    howItWorks: [
      "MODIS sweeps a 2,330 km strip; neighbouring strips leave small gaps at the equator, so each place is seen every one to two days.",
      "Terra was placed to cross the equator at 10:30 in the morning, when there are fewest clouds over land; Aqua crosses in the afternoon, so together they watch the day change.",
      "With no inclination corrections since 2020, Terra drifts lower and earlier: it crossed at 10:15 by late 2022 and keeps sliding, which shifts its shadows against the record.",
      "Its snow, fire and haze products continue on VIIRS, which is why this page's daily layers come from NOAA-20.",
    ],
    seesLayers: [],
    links: [{ label: "Terra at NASA", url: "https://science.nasa.gov/mission/terra/" }],
  },
  Aqua: {
    key: "Aqua",
    kindWord: "Wide camera",
    kicker: "Earth-science satellite · NASA",
    plain: "Since 2002 it has measured Earth's water every afternoon: clouds, rain, snow, sea ice and the warmth of the ocean. It drifts with no fuel for corrections, and its science is projected to end in September 2027.",
    goodFor: ["Sea temperature", "Water vapour", "Sea ice", "Clouds"],
    instrument: "MODIS (36 bands, 2,330 km strip) with AIRS, an infrared sounder with 2,378 channels, plus AMSU and CERES.",
    howItWorks: [
      "Aqua was placed to cross the equator at 13:30, three hours after Terra, so that the two together catch clouds building over a day.",
      "MODIS's thermal bands near 11 and 12 µm measure the temperature of the sea surface; they are one input to blended sea-temperature maps such as NASA's MUR.",
      "AIRS splits infrared light into 2,378 channels, enough to work out temperature and humidity at different heights in the atmosphere.",
      "Free-drifting since December 2021, it slowly loses height and its crossing time moves, so its newest years compare less directly with its first.",
    ],
    seesLayers: [],
    links: [{ label: "Aqua at NASA", url: "https://science.nasa.gov/mission/aqua/" }],
  },
};

export function missionFor(record: Pick<SatelliteRecord, "mission">): Mission | null {
  return MISSIONS[record.mission] ?? null;
}
