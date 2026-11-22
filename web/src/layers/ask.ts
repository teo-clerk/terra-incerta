// A layer whose tiles come from a new host (the registry's ask_first: EUMETSAT's view service) reaches that host only
// after the visitor turns it on themselves, for the rest of the visit (fusion rule 3, as the Sentinel-2 press). The
// tiles' provider and the cursor's reading both ask here, so no other path to the switch (a held layer, a story) can
// contact the host first.

type Hosted = { ask_first?: boolean; tiles: { url?: string | null } };

let allowed: ReadonlySet<string> = new Set();

/** The host a layer's tiles come from, or null. */
export function hostOf(layer: Hosted): string | null {
  try { return new URL(layer.tiles.url ?? "").hostname || null; } catch { return null; }
}

/** Whether the page may ask this layer's host for tiles now. */
export function mayAsk(layer: Hosted): boolean {
  if (!layer.ask_first) return true;
  const host = hostOf(layer);
  return host !== null && allowed.has(host);
}

/** What a press on a row's switch does (``on``: the row was on; ``checked``: what the checkbox now says). Turning a
 * row on asks its host. A row turned on by something else (a hold, a story) before its host was asked shows checked,
 * so its first press unchecks it: that press asks the host and keeps the row on, rather than turning off a layer the
 * visitor never saw. */
export function press(layer: Hosted, on: boolean, checked: boolean): { on: boolean } {
  const asking = checked || (on && Boolean(layer.ask_first) && !mayAsk(layer));
  if (asking) allowAsking(layer);
  return { on: checked || asking };
}

/** How many hosts this visit has allowed: a dependency for what is worked out from ``mayAsk`` (it only grows). */
export const askedCount = (): number => allowed.size;

/** The visitor turned this layer on: its host may be asked for the rest of the visit. */
export function allowAsking(layer: Hosted): void {
  const host = hostOf(layer);
  if (layer.ask_first && host) allowed = new Set([...allowed, host]);
}

/** A credit with "{year}" (EUMETSAT asks for the year of distribution) gets the year of the frame or day shown. */
export function withYear(text: string, day: string): string {
  return text.replaceAll("{year}", /^\d{4}/.test(day) ? day.slice(0, 4) : String(new Date().getUTCFullYear()));
}
