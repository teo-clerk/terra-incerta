// The Arena's numbers said in words: what each metric measures (worded after doc 06 §4–6) and which row of a
// comparison scored higher.

export interface Metric {
  id: string;
  name: string;
  /** Which of the three questions it scores. */
  question: string;
  plain: string;
}

export const METRICS: readonly Metric[] = [
  { id: "p_at_k", name: "P@100", question: "Find places like this", plain: "Of the 100 places a method ranks most like the query, the share that really are the same kind of place. Places within the exclusion radius of the query do not count, so it cannot score by finding the query itself." },
  { id: "ap", name: "AP", question: "Find places like this", plain: "Average precision: the same idea over the whole ranking, not just the top 100. 1 would put every true match before every other place." },
  { id: "boyce", name: "Boyce", question: "Map where a species can live", plain: "The continuous Boyce index, per species on held-out blocks: does the habitat map rise where the species is actually recorded? From −1 to 1; 0 is no better than chance." },
  { id: "auc", name: "AUC", question: "Map where a species can live", plain: "The chance that a real record ranks above a random background point. 0.5 is chance, 1 is perfect; it depends on how wide the species' range is, so it is read beside Boyce." },
  { id: "change_ap", name: "Change AP", question: "Find what changed", plain: "Average precision for burnt against stable cells: how well the cells that really burnt are ranked first. Here the burns are planted, like everything in the synthetic world. On real data \"burnt\" will mean mapped by EFFIS, which misses small fires, so a method that finds them would be marked down for false alarms it did not make." },
];

export const metricName = (id: string): string => METRICS.find((m) => m.id === id)?.name ?? id;

/** The two row numbers a comparison's name puts against each other ("row07-row08" → [7, 8]). */
export function comparisonRows(name: string): [number, number] | null {
  const m = /^row(\d{1,2})-row(\d{1,2})$/.exec(name);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

/** The verdict of a paired comparison in words: which row scores higher, or that no difference is detectable. */
export function verdictWords(name: string, verdict: string | undefined): string {
  if (!verdict) return "—";
  const rows = comparisonRows(name);
  if (!rows) return verdict;
  if (verdict === "a > b") return `Row ${rows[0]} scores higher`;
  if (verdict === "a < b") return `Row ${rows[1]} scores higher`;
  return verdict.charAt(0).toUpperCase() + verdict.slice(1);
}
