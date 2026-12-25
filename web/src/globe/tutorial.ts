// The guided tour of the page itself, for a first visit (Tutorial.tsx draws it, useTutorial.ts runs it): its steps in
// order, and the address that starts it again, #/?tutorial=1, which About links to. An address that names a card or a
// story is theirs: they are what the visitor was sent to see. (place/tour.ts is another tour, of places.)

import { parseDeepLink } from "./selection";
import { parseStoryLink } from "./storyLink";

export const STEPS = ["globe", "layers", "evidence", "search", "satellites"] as const;
export type StepId = (typeof STEPS)[number];

/** Whether the address names a card or a story of its own. */
export const namesSomething = (hash: string): boolean => parseDeepLink(hash) !== null || parseStoryLink(hash) !== null;

/** Whether the address asks for the guided tour, and for nothing else. */
export function parseTutorialLink(hash: string): boolean {
  const [route, query = ""] = hash.split("?", 2);
  if (route !== "#/" && route !== "#" && route !== "") return false;
  return new URLSearchParams(query).get("tutorial") === "1" && !namesSomething(hash);
}
