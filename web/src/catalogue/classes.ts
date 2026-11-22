// A catalogue object's class, from the CelesTrak groups it came in, strongest first. Group membership is the only
// evidence used (no UCS database, no SATCAT), so nothing beyond CelesTrak's GP data is republished; the classes are
// coarser than God's Eye View's for it.
// Idea from God's Eye View: src/layers/satellites/classes.js (classes in legend order, strongest evidence first).

export type SatelliteClass = "stations" | "navigation" | "weather" | "observation" | "science" | "geostationary" | "bright";

export const CLASS_ORDER: readonly SatelliteClass[] = ["stations", "navigation", "weather", "observation", "science", "geostationary", "bright"];

export const CLASS_NAMES: Record<SatelliteClass, string> = {
  stations: "Crewed stations",
  navigation: "Navigation",
  weather: "Weather",
  observation: "Earth observation",
  science: "Science",
  geostationary: "Geostationary belt",
  bright: "Other bright objects",
};

/** Which class each group gives; the first class in CLASS_ORDER among an object's groups wins. */
const GROUP_CLASS: Readonly<Record<string, SatelliteClass>> = {
  stations: "stations",
  "gps-ops": "navigation", "glo-ops": "navigation", galileo: "navigation", beidou: "navigation",
  weather: "weather",
  resource: "observation", sar: "observation", planet: "observation",
  science: "science",
  geo: "geostationary",
  visual: "bright",
};

export function classOf(groups: readonly string[]): SatelliteClass | null {
  const classes = new Set(groups.flatMap((g) => (Object.hasOwn(GROUP_CLASS, g) ? [GROUP_CLASS[g]] : [])));
  return CLASS_ORDER.find((c) => classes.has(c)) ?? null;
}

/** The groups a file's bit field names, against the file's own list of group names (bit i is names[i]). */
export function groupsOf(bits: number, names: readonly string[]): string[] {
  return names.filter((_, i) => (bits & (1 << i)) !== 0);
}
