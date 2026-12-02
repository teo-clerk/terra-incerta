// The Layers drawer's jump bar (docs/plans/2026-11-layer-picker.md, stage 2): six places in the long list, each one
// press away. Each chip is named after where it lands, so none claims "live" for a three-hourly still or "weather" for
// sea ice. A row chip lands on a registry row's switch (`layer-<id>`), a section chip on a section's heading.

export type JumpKind = "row" | "section";

export interface Jump {
  readonly label: string;
  readonly kind: JumpKind;
  /** A registry layer's id for a row, a heading's id for a section. */
  readonly id: string;
}

/** The drawer's section headings, in the drawer's order. */
export const SECTION_IDS: readonly string[] = [
  "layers-overlay", "layers-base", "layers-map", "layers-night", "layers-sky",
  "layers-wind", "layers-moving", "layers-air", "layers-ground",
];

/** In the drawer's order, so the bar reads top to bottom as the list does. */
export const JUMPS: readonly Jump[] = [
  { label: "Fire", kind: "row", id: "viirs_fires" },
  { label: "Clouds", kind: "row", id: "goes_east_infrared" },
  { label: "Photos", kind: "section", id: "layers-base" },
  // Map lands on its first row, not its heading: the heading and its note would take a row's room from the landing.
  { label: "Map", kind: "row", id: "natural_earth_names" },
  { label: "Wind", kind: "section", id: "layers-wind" },
  { label: "Aircraft", kind: "section", id: "layers-air" },
];

/** The chips whose row is in the drawer; a section chip always is. */
export const jumpsFor = (listedIds: readonly string[]): Jump[] =>
  JUMPS.filter((jump) => jump.kind === "section" || listedIds.includes(jump.id));

/** The id of the element a chip lands on: a row's switch or a section's heading. */
export const targetIdOf = (jump: Jump): string => (jump.kind === "row" ? `layer-${jump.id}` : jump.id);

export interface Landing {
  /** The target's top on screen. */
  readonly targetTop: number;
  /** The top of the drawer's scrolling area on screen. */
  readonly containerTop: number;
  /** How far the drawer is scrolled now. */
  readonly scrollTop: number;
  /** How much of the drawer's top the bar covers. */
  readonly barHeight: number;
  /** How far the drawer can scroll. */
  readonly scrollMax: number;
}

/** Where to scroll the drawer so the target's top sits just under the bar, kept within the list's two ends. */
export function jumpTop({ targetTop, containerTop, scrollTop, barHeight, scrollMax }: Landing): number {
  const wanted = Math.round(scrollTop + (targetTop - containerTop) - barHeight);
  return Math.min(Math.max(wanted, 0), Math.max(scrollMax, 0));
}

/** The most of the drawer's visible height the bar may cover and still stick: past it (two lines at 400 % zoom take
 *  about half), the bar sits at the list's top and scrolls away with it. */
export const MAX_BAR_SHARE = 0.25;

/** Whether the bar sticks over the list. A drawer not yet laid out (no height) keeps the bar sticking. */
export const barSticks = (barHeight: number, drawerHeight: number): boolean =>
  drawerHeight <= 0 || barHeight <= drawerHeight * MAX_BAR_SHARE;

/** The reader's own input on the list: any of these during a glide means they took it over. A scroll is not one. */
export const READER_INPUT = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/**
 * Once the list's glide has ended, aims at the place again, once, unless the reader's own input took the glide over
 * first. Aborting the returned controller calls it off: a second press, or the bar going away.
 */
export function afterGlide(list: EventTarget, aimAgain: () => void): AbortController {
  const watch = new AbortController();
  const { signal } = watch;
  for (const type of READER_INPUT) list.addEventListener(type, () => watch.abort(), { signal, passive: true });
  list.addEventListener("scrollend", () => { watch.abort(); aimAgain(); }, { signal, once: true });
  return watch;
}
