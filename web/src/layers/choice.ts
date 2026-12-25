// Which layers can be on together. Two daily pictures on top of each other hide one another, and two overlays mix
// their colours into something no legend explains, so each of those groups holds one layer at a time.

type Choosable = { id: string; category: string; tiles: { temporal: string }; part_of?: string | null };
type Keyed = Choosable & { legend: unknown };

/** The switch a layer is drawn under: its own, or for a part (one satellite's disc of a picture several make) its
 * whole's, which also sets its opacity. */
export const switchOf = (layer: Choosable): string => layer.part_of ?? layer.id;

/** The layers listed and switched on their own: every layer but the parts. */
export const listed = <T extends Choosable>(layers: readonly T[]): T[] => layers.filter((l) => !l.part_of);

/** The parts drawn under ``id``'s switch. */
export const partsOf = <T extends Choosable>(layers: readonly T[], id: string): T[] => layers.filter((l) => l.part_of === id);

export type Group = "daily-base" | "overlay";

export function exclusiveGroup(layer: Choosable): Group | null {
  if (layer.category === "overlay") return "overlay";
  if (layer.category === "base" && layer.tiles.temporal === "daily") return "daily-base";
  return null;
}

/** The switches after turning ``id`` on or off: turning one on turns off the others in its group. */
export function withToggle(layers: readonly Choosable[], enabled: Readonly<Record<string, boolean>>, id: string, on: boolean): Record<string, boolean> {
  const target = layers.find((l) => l.id === id);
  const group = target ? exclusiveGroup(target) : null;
  const next: Record<string, boolean> = { ...enabled, [id]: on };
  if (!on || !group) return next;
  for (const l of layers) if (l.id !== id && exclusiveGroup(l) === group) next[l.id] = false;
  return next;
}

/** The layer whose key is shown on the globe: the overlay switched on, else a switched-on picture that has a key
 * (the false-colour view), else none. A layer faded out at this height (``visible`` false) has no key to show. */
export function keyLayerOf<T extends Keyed>(layers: readonly T[], enabled: Readonly<Record<string, boolean>>,
  visible: (layer: T) => boolean = () => true): T | null {
  const on = listed(layers).filter((l) => enabled[l.id] && l.legend && visible(l));
  return on.find((l) => l.category === "overlay") ?? on.find((l) => l.category === "base") ?? null;
}

/** The switches as drawn while the console's measured look holds ``held`` on (it is on and its group's others are off),
 * and while a story shows ``story``: only the story's overlays, its daily picture if it names one, over the rest of
 * the visitor's switches. ``null`` is no story; an empty list is a chapter that names no row, which still sets the
 * visitor's overlays aside. The visitor's own switches are left as they were, and come back when the hold or the
 * story ends. */
export function drawnSwitches(layers: readonly Choosable[], chosen: Readonly<Record<string, boolean>>, held: string | null,
  story: readonly string[] | null = null): Readonly<Record<string, boolean>> {
  const looked = held ? withToggle(layers, chosen, held, true) : chosen;
  if (story === null) return looked;
  const overlay = new Set(layers.filter((l) => exclusiveGroup(l) === "overlay").map((l) => l.id));
  const cleared = Object.fromEntries(Object.entries(looked).map(([id, on]) => [id, on && !overlay.has(id)]));
  return story.reduce((drawn, id) => withToggle(layers, drawn, id, true), cleared);
}

type Pictured = Choosable & { tiles: { url?: string | null } };

/** Whether the picture ``base`` is the one on view: switched on, with nothing the visitor switched on drawn over it
 * (another picture, or a tiled map) that is ``showing`` now. Overlays are read on top of whatever picture is there, so
 * they do not count, nor does ``closeUp``, the base's own. ``layers`` are in drawing order, first at the bottom. */
export function isOnView<T extends Pictured>(layers: readonly T[], enabled: Readonly<Record<string, boolean>>, base: string,
  closeUp: string, showing: (layer: T) => boolean): boolean {
  const at = layers.findIndex((l) => l.id === base);
  if (at < 0 || !enabled[base]) return false;
  return !layers.slice(at + 1).some((l) => l.id !== closeUp && (l.category === "base" || l.category === "map")
    && Boolean(l.tiles.url) && (enabled[l.id] ?? false) && showing(l));
}

/** Whether switching ``id`` ends the hold: another layer of the held one's group asks to be drawn instead. */
export function endsHold(layers: readonly Choosable[], held: string | null, id: string, on: boolean): boolean {
  if (!held || !on || id === held) return false;
  const holder = layers.find((l) => l.id === held);
  const asker = layers.find((l) => l.id === id);
  const group = holder ? exclusiveGroup(holder) : null;
  return group !== null && asker !== undefined && exclusiveGroup(asker) === group;
}
