// The shapes of the JSON the page reads. Each is written by a Python command, never by hand:
// layers.json by `eoatlas-registry`, elements.json by `eoatlas-elements`, arena.json and lab/*.json by `eoatlas-lab`.

export type Origin = "official" | "own-model" | "forecast";
export type Kind = "observation" | "retrieval" | "forecast" | "model" | "reference";
/** The picture underneath, something read on top of it, names and borders, or the night side's lights. */
export type Category = "base" | "overlay" | "map" | "night";

export interface TileSource {
  /** ``wms``: the URL asks for each tile by its Web Mercator box ({westProjected} … {northProjected}). */
  type: "xyz" | "wmts-kvp" | "wms" | "tms-bundled" | "geojson" | "none";
  url: string | null;
  max_zoom: number;
  min_zoom: number;
  tile_size: number;
  temporal: "static" | "daily" | "subdaily";
  lag_days: number;
  /** A frame layer's rule (layers/frames.ts): minutes between frames, publishing lag, and the oldest frame shown. */
  step_minutes?: number | null;
  lag_minutes?: number | null;
  max_age_minutes?: number | null;
  /** Drawn only between these longitudes, west to east (registry.py). */
  lon_band?: [number, number] | null;
}

export interface Layer {
  id: string;
  title: string;
  /** Drawn as part of another layer, under its switch, key and row (registry.py). */
  part_of?: string | null;
  /** Its tiles come from a new host, asked only after the visitor turns it on (registry.py, layers/ask.ts). */
  ask_first?: boolean;
  origin: Origin;
  kind: Kind;
  category: Category;
  producer: string;
  licence: string;
  licence_url: string | null;
  attribution: string;
  /** Null only for a daily layer, whose date the browser computes (see layerDate). */
  data_date: string | null;
  refresh_interval_days: number | null;
  description: string;
  caveat: string | null;
  tiles: TileSource;
  /** The address and caveat of a site built with the producer's key (registry.py, layers/arcgis.ts). */
  with_key?: { url: string; caveat: string } | null;
  legend: LegendSpec | null;
  /** Fleet satellites whose data made the layer; links to their cards. */
  made_by: number[];
  resolution_m: number | null;
  sensitive: boolean;
  trust_panel: string | null;
  issue_time: string | null;
  valid_time: string | null;
  default_on: boolean;
  live: boolean;
  lighting: "any" | "day" | "night";
  min_view_km: number | null;
  opacity: number;
  stale: boolean;
  age_days: number | null;
}

export interface LegendClass {
  colour: string;
  label: string;
}

/** How to read a layer: a GIBS colormap (in legends.json) or a class table. */
export interface LegendSpec {
  type: "colormap" | "classes";
  colormap: string | null;
  classes: LegendClass[];
  /** What a transparent pixel means for this layer. */
  gaps: string | null;
  /** Swatches are typical colours of a natural image, not a palette: never matched against pixels. */
  typical: boolean;
}

export interface ColorMapEntry {
  rgb: [number, number, number];
  label: string;
}

export interface ColorMap {
  title: string;
  units: string;
  legend_type: string;
  min_label: string | null;
  max_label: string | null;
  entries: ColorMapEntry[];
}

/** legends.json, written by `eoatlas-legends`. */
export interface LegendsFile {
  fetched: string;
  colormaps: Record<string, { url: string; maps: ColorMap[] }>;
}

export interface LayerRegistry {
  compiled: string;
  layers: Layer[];
}

export interface Swath {
  kind: "nadir" | "side" | "track";
  width_km: number | null;
  near_incidence_deg: number | null;
  far_incidence_deg: number | null;
  look: "right" | "left" | null;
  instrument: string;
  verified: boolean;
  daylight_only: boolean;
  /** What it measures, as the board prints it. */
  sees: "optical" | "radar" | "atmosphere" | "altimetry";
}

export type Omm = Record<string, string | number>;

export interface SatelliteRecord {
  norad: number;
  name: string;
  mission: string;
  status: "operational" | "extension" | "commissioning" | "ended";
  /** The Copernicus Sentinels, or a NASA/NOAA/USGS satellite whose data make the page's daily layers. */
  group: "copernicus" | "partner";
  swath: Swath;
  note: string;
  draws_footprint: boolean;
  omm: Omm | null;
  epoch: string | null;
  age_limit_days: number;
  age_limit_set_by: string;
  missing_elements: boolean;
}

export interface ErrorModel {
  source: "measured" | "provisional";
  e0_km: number;
  growth_km_per_day: number;
  quad_e0_km?: number;
  quad_c_km_per_day2?: number;
  max_measured_age_days?: number;
  measured: string | null;
  method: string;
}

export interface ElementsFile {
  generated: string;
  fetched: string;
  attribution: string;
  epsilon: number;
  error_model: ErrorModel;
  satellites: SatelliteRecord[];
}

export interface DossierSection {
  key: string;
  title: string;
  value: string | null;
  detail?: string;
  origin: Origin;
  source: string;
  dataDate: string | null;
  abstained: boolean;
  reason?: string;
}
