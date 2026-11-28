// A layer's title split at its trailing bracket, so the drawer can draw the source and resolution quieter than the
// name. Joined again, the parts are exactly the title: the switch's spoken name does not change.

export type TitleParts = { name: string; more: string };

/** The name, then a last bracket that holds no other bracket, with the space before it. */
const TRAILING_BRACKET = /^(.*?\S)(\s*\([^()]*\))$/;

export function titleParts(title: string): TitleParts {
  const match = TRAILING_BRACKET.exec(title);
  return match ? { name: match[1], more: match[2] } : { name: title, more: "" };
}
