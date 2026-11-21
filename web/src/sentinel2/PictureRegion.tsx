// A card's 10 m picture section, the same on a point's card and an event's: its heading, the picture, and while
// pictures are asked for, what that sends and the way to stop. Stopping keeps focus in the section instead of
// dropping it to the page. A card that offers no picture (a storm, a quake) gets the heading and the reason, not a
// landmark of its own.

import { useId, useRef, type ReactNode } from "react";

type Props = {
  title: string;
  offered: boolean;
  asked: boolean;
  /** What each place now sends, after "You asked for pictures:". */
  sends: string;
  onStop: () => void;
  children: ReactNode;
};

export function PictureRegion({ title, offered, asked, sends, onStop, children }: Props) {
  const id = useId();
  const region = useRef<HTMLElement>(null);
  if (!offered) {
    return (
      <>
        <h3 className="sheet-h">{title}</h3>
        {children}
      </>
    );
  }
  const stop = () => { onStop(); requestAnimationFrame(() => region.current?.focus({ preventScroll: true })); };
  return (
    <section ref={region} tabIndex={-1} aria-labelledby={id} className="picture-region">
      <h3 id={id} className="sheet-h">{title}</h3>
      {children}
      {asked && (
        <p className="sheet-small sheet-privacy">
          You asked for pictures: {sends}{" "}
          <button type="button" className="link-button" onClick={stop}>Stop sending places</button>
        </p>
      )}
    </section>
  );
}
