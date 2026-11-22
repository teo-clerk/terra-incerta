// The sensor looks (console mode, phase 2 of the fusion): full-screen styles over the globe's picture, after God's
// Eye View's four (src/styles/). None of them measures anything, and each says so wherever it is named.

export type LookId = "thermal" | "nightVision" | "crt" | "noir";

export interface Look {
  id: LookId;
  name: string;
  /** The number key that turns it on while the globe has the focus (0 turns any look off). */
  key: string;
  /** The caption's words while it is on. */
  caption: string;
}

export const LOOKS: readonly Look[] = [
  { id: "thermal", name: "Thermal", key: "1", caption: "Styled picture: a thermal camera's look, its colours made from brightness, not temperature" },
  { id: "nightVision", name: "Night vision", key: "2", caption: "Styled picture: a night-vision tube's look, the picture's brightness amplified in green" },
  { id: "crt", name: "CRT", key: "3", caption: "Styled picture: an old cathode-ray screen's look" },
  { id: "noir", name: "Noir", key: "4", caption: "Styled picture: black and white, with grain" },
];

export const lookById = (id: string): Look | undefined => LOOKS.find((l) => l.id === id);

/** The look a key asks for: null for 0 (the plain picture), undefined for a key that is not a look's. */
export function lookForKey(key: string): LookId | null | undefined {
  if (key === "0") return null;
  return LOOKS.find((l) => l.key === key)?.id;
}
