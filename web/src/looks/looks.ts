// The looks (console mode, phase 2 of the fusion). The styled ones are full-screen styles over the globe's picture,
// after God's Eye View's four (src/styles/): none of them measures anything, and each says so wherever it is named.
// The measured one shows a registry layer whose colours are numbers, with its key: it measures, and says by what.

import { formatDate } from "../lib/format";

export type StyledLookId = "thermal" | "nightVision" | "crt" | "noir";
export type MeasuredLookId = "thermalMeasured";
export type LookId = StyledLookId | MeasuredLookId;

interface LookBase {
  name: string;
  /** The number key that turns it on while the globe has the focus (0 turns any look off). */
  key: string;
  /** The plate's first words while it is on. */
  caption: string;
}

export interface StyledLook extends LookBase {
  kind: "styled";
  id: StyledLookId;
  /** Where the same idea is measured, said on the plate. */
  measuredInstead?: string;
}

export interface MeasuredLook extends LookBase {
  kind: "measured";
  id: MeasuredLookId;
  /** The registry layer it shows (configs/layers.yaml), whose key reads the numbers. */
  layer: string;
  units: string;
}

export type Look = StyledLook | MeasuredLook;

export const STYLED_LOOKS: readonly StyledLook[] = [
  { kind: "styled", id: "thermal", name: "Thermal", key: "1", caption: "Styled picture: a thermal camera's look, its colours made from brightness, not temperature",
    measuredInstead: "For heat measured by VIIRS, press 5." },
  { kind: "styled", id: "nightVision", name: "Night vision", key: "2", caption: "Styled picture: a night-vision tube's look, the picture's brightness amplified in green",
    measuredInstead: "For lights measured by VIIRS (2016), City lights at night is in the Layers list." },
  { kind: "styled", id: "crt", name: "CRT", key: "3", caption: "Styled picture: an old cathode-ray screen's look" },
  { kind: "styled", id: "noir", name: "Noir", key: "4", caption: "Styled picture: black and white, with grain" },
];

export const MEASURED_LOOKS: readonly MeasuredLook[] = [
  { kind: "measured", id: "thermalMeasured", name: "Thermal, measured", key: "5", layer: "viirs_brightness_temperature", units: "kelvin",
    caption: "Measured by VIIRS on NOAA-20: brightness temperature at 11.45 µm, daytime passes" },
];

export const LOOKS: readonly Look[] = [...STYLED_LOOKS, ...MEASURED_LOOKS];

export const lookById = (id: string): Look | undefined => LOOKS.find((l) => l.id === id);

const TURN_OFF = "Press 0 on the globe, or choose None, to turn it off.";

/** The plate's words while a styled look is on: what it is, where the same idea is measured, whether the keys drawn
 * below it still apply, and how to turn it off. */
/** What kind of picture a look makes, in a few words, where its plate does not fit (the console's display, a phone's
 * pill while a sheet is open). The measured look's are its caption's opening: who measured it. */
export function lookKindWords(look: Look): string {
  return look.kind === "styled" ? "Styled picture: its colours are changed" : look.caption.slice(0, look.caption.indexOf(":"));
}

export function lookPlate(look: StyledLook, keyed: boolean): string {
  const instead = look.measuredInstead ? ` ${look.measuredInstead}` : "";
  const keys = keyed ? " Its colours are changed, so the keys below describe the picture without it." : "";
  return `${look.caption}.${instead}${keys} ${TURN_OFF}`;
}

/** The plate's words while the measured look is on: what measured it, on which day (when known), and that the key
 * below reads it; while its tiles are failing, it says so instead of promising a picture. */
export function measuredPlate(look: MeasuredLook, day: string | null, failing: boolean): string {
  const when = day ? `, on ${formatDate(new Date(`${day}T00:00:00Z`))}` : "";
  const reading = failing
    ? "Its tiles are failing to load, so what shows may be incomplete or missing."
    : `The key below reads it in ${look.units}.`;
  return `${look.caption}${when}. ${reading} ${TURN_OFF}`;
}

/** The look a key asks for: null for 0 (the plain picture), undefined for a key that is not a look's. */
export function lookForKey(key: string): LookId | null | undefined {
  if (key === "0") return null;
  return LOOKS.find((l) => l.key === key)?.id;
}
