// The wildfire story's 10 m chapters in words (fusion phase 6, stage 2): the two pictures and where the divider puts
// them, why there is no pair, and the burned area by class, as the fire's card counts it (sentinel2/words.ts and
// severity.ts), so the story and the card never disagree.

import { formatDate } from "../lib/format";
import { FIRST_BURNED, SEVERITY, burnedKm2, type SeverityCounts } from "../sentinel2/severity";
import { areaRows, km2Text, pairNoneText, percentText } from "../sentinel2/words";

type Found = { scene: { satellite: string; taken: Date }; clear: number };
type Pair =
  | { kind: "idle" }
  | { kind: "searching" }
  | { kind: "none"; missing: "before" | "after"; screened: number; listed: { before: number; after: number } }
  | { kind: "error"; message: string }
  | { kind: "ready"; before: Found; after: Found };
type Burn =
  | { kind: "idle" }
  | { kind: "measuring" }
  | { kind: "done"; regionKm2: number; area: { counts: SeverityCounts } }
  | { kind: "error"; message: string };

const side = (label: string, f: Found) => `${label}: ${f.scene.satellite} on ${formatDate(f.scene.taken)}, ${percentText(f.clear)} clear.`;

/** The pair chapter's line under its text, from the search's state. ``hiddenAfter``: the clock is before the picture
 * after was taken (it could not be moved there), so that picture is not drawn. */
export function pairLine(pair: Pair, hiddenAfter: boolean): string {
  switch (pair.kind) {
    case "idle": return "";
    case "searching": return "Searching Sentinel-2 for a clear picture since the first report, and one from before it…";
    case "none": return pairNoneText(pair);
    case "error": return `The Sentinel-2 archive could not be read: ${pair.message}. This chapter shows nothing rather than a guess.`;
    case "ready": {
      const where = "The picture before is left of the white divider on the globe, after to its right; drag it to compare.";
      const hidden = hiddenAfter ? " The clock cannot reach the moment the picture after was taken, so it is hidden." : "";
      return `${side("Before", pair.before)} ${side("After", pair.after)} ${where}${hidden}`;
    }
  }
}

export interface SeverityRow { label: string; km2: number; rgb: readonly [number, number, number] }

/** The severity chapter's line: the burned area over the box, then each burned class, worst first, with its colour. */
export function severityLine(burn: Burn): { text: string; rows: SeverityRow[] } {
  if (burn.kind === "idle") return { text: "", rows: [] };
  if (burn.kind === "measuring") return { text: "Counting the burned area over the whole box…", rows: [] };
  if (burn.kind === "error") return { text: `The burned area could not be counted: ${burn.message}.`, rows: [] };
  const { counts } = burn.area;
  const rows = areaRows(counts, burn.regionKm2).filter((r) => r.index >= FIRST_BURNED)
    .map((r) => ({ label: r.label, km2: r.km2, rgb: SEVERITY[r.index].rgb as readonly [number, number, number] }));
  const total = `Burned, at any severity: ${km2Text(burnedKm2(counts, burn.regionKm2))} of the ${km2Text(burn.regionKm2)} box.`;
  const classes = rows.map((r, i) => `${i === 0 ? r.label : r.label.toLowerCase()} ${km2Text(r.km2)}`).join(", ");
  return { text: rows.length ? `${total} ${classes}.` : `${total} No burn severity class is drawn here.`, rows };
}
