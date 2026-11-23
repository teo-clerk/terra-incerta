// What the globe draws at a glance and what it keeps back until asked. The landing view is a large, quiet Earth with
// the satellites as small dots; their names, tracks and strips appear when their tab or a satellite's card is open,
// events when their tab or an event's card is open or the camera comes closer, and place names fade in closer still.
// A selected or hovered satellite always shows its own name and track: that is the layers' rule, not this one.
//
// Every height is a share of the landing height, which changes with the window (framing.ts, homeHeight).

export type Drawer = "layers" | "events" | "satellites" | "places";
export type CardKind = "point" | "satellite" | "object" | "event" | "family" | "ship" | "cell" | "aircraft" | "camera";

export interface RevealInput {
  drawer: Drawer | null;
  card: CardKind | null;
  /** The camera's height now. */
  heightKm: number;
  /** The landing view's height for this window. */
  homeKm: number;
}

export interface Revealed {
  /** Names, tracks, swath paint and its key for every satellite; when false, dots only. */
  satelliteDetail: boolean;
  /** Event marks drawn and clickable. Hidden marks cannot be clicked. */
  events: boolean;
  /** Place names and borders, 0 (hidden) to 1 (by the basemap's own rules). */
  names: number;
}

/** Below this share of the landing height the event marks are drawn without being asked for. */
export const EVENTS_BELOW = 0.6;
/** Place names start to fade in below this share of the landing height… */
export const NAMES_FROM = 0.75;
/** …and are fully shown below this one. */
export const NAMES_FULL = 0.6;

const EVERYTHING: Revealed = { satelliteDetail: true, events: true, names: 1 };

export function reveal({ drawer, card, heightKm, homeKm }: RevealInput): Revealed {
  if (!(homeKm > 0)) return EVERYTHING;
  const share = heightKm / homeKm;
  const fade = (NAMES_FROM - share) / (NAMES_FROM - NAMES_FULL);
  return {
    satelliteDetail: drawer === "satellites" || card === "satellite",
    events: drawer === "events" || card === "event" || card === "family" || share < EVENTS_BELOW,
    names: drawer === "layers" ? 1 : Math.min(1, Math.max(0, fade)),
  };
}
