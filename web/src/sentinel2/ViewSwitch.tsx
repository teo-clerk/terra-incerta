// The switch between ways of seeing a picture: a radio group drawn as tiles (arrow keys move between them). A view
// the pictures lack the bands for cannot be chosen, and a visible line says so, since a disabled radio cannot be
// focused to ask why.

import { useId } from "react";
import type { Mode } from "./bands";
import { MODE_WORDS } from "./words";

type Props = {
  order: readonly Mode[];
  /** The views the pictures have the files for. */
  available: readonly Mode[];
  /** The view on the globe. */
  chosen: Mode;
  /** The view asked for, which the pictures may lack the bands for. */
  asked: Mode;
  /** "This scene" or "These pictures", for the line on missing bands. */
  whose: string;
  onMode: (mode: Mode) => void;
};

const lower = (m: Mode) => MODE_WORDS[m].label.toLowerCase();

export function ViewSwitch({ order, available, chosen, asked, whose, onMode }: Props) {
  const name = useId(), noteId = useId();
  const missing = order.filter((m) => !available.includes(m));
  const note = missing.length === 0 ? null
    : `${whose} ${whose.startsWith("These") ? "lack" : "lacks"} the bands for ${missing.map(lower).join(" and ")}${asked !== chosen ? `, so ${whose.startsWith("These") ? "they are" : "it is"} shown in ${lower(chosen)}` : ""}.`;
  return (
    <>
      <fieldset className="scene-modes" aria-describedby={note ? noteId : undefined}>
        <legend className="visually-hidden">How to see it</legend>
        {order.map((m) => (
          <label key={m} className="tile-button">
            <input type="radio" name={name} value={m} checked={chosen === m} disabled={!available.includes(m)} onChange={() => onMode(m)} />
            <span>{MODE_WORDS[m].label}</span>
          </label>
        ))}
      </fieldset>
      {note && <p id={noteId} className="sheet-small">{note}</p>}
    </>
  );
}
