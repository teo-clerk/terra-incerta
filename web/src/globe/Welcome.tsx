// A first visit's welcome, in the invitation's place: what the picture is, in two sentences, and three things to do
// with it. It waits for nothing: the day's event fills in its own row when the feeds answer, so no button moves under
// the pointer. On a first visit the guided tour (Tutorial.tsx) comes before it, and finishing that leads here, with the
// focus. Opening anything ends the first visit; after that the landing view offers the day's story (Invitation.tsx).

import { useEffect, useRef, useState } from "react";
import type { Place } from "../place/PlaceFinder";
import { askLocation } from "../place/locate";
import { firstStop, TOUR } from "../place/tour";
import { Icon } from "../ui/Icon";
import type { Story } from "./story";

type Props = {
  /** The day's story; undefined while the event feeds load. */
  story: Story | null | undefined;
  /** How many times faster than life the clock runs; 1 or less says nothing. */
  speed: number;
  onTour: () => void;
  onPlace: (p: Place) => void;
  onStory: (s: Story) => void;
  onEvents: () => void;
  onDismiss: () => void;
};

export function Welcome({ story, speed, onTour, onPlace, onStory, onEvents, onDismiss }: Props) {
  const [finding, setFinding] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // Gone (something else was opened) before the browser answered: the later choice wins.
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);

  const locate = () => {
    if (finding) return;
    setFinding(true);
    setMessage(null);
    askLocation(
      (p) => { if (here.current) onPlace(p); },
      (why) => { if (here.current) { setFinding(false); setMessage(why); } },
    );
  };
  const event = story?.kind === "event" ? story : null;

  return (
    <section className="invitation welcome" aria-label="Start here" tabIndex={-1}>
      <div className="invitation-text">
        <h2 className="invitation-title">See who is watching the Earth</h2>
        <p className="invitation-line">
          Each dot is a satellite that observes the Earth, placed by its latest orbit data.{speed > 1 && ` Time runs ${speed} times faster than life.`} The dark side is night.
        </p>
      </div>
      <div className="doors">
        <button type="button" className="sign-button door" onClick={onTour}>
          <Icon name="play" size={18} />
          <span className="sign-text"><span>Fly me somewhere spectacular</span><span className="sign-sub">The {firstStop().name}, then {TOUR.length - 1} more places</span></span>
        </button>
        <button type="button" className="tile-button door" onClick={locate} aria-disabled={finding || undefined}>
          <Icon name="locate" size={18} />
          <span className="sign-text"><span>{finding ? "Finding you…" : "When will a satellite photograph me?"}</span><span className="sign-sub">Your location stays in this browser</span></span>
        </button>
        <button type="button" className="tile-button door" onClick={() => (event ? onStory(event) : onEvents())}>
          <Icon name="pulse" size={18} />
          <span className="sign-text"><span>What is happening on Earth?</span><span className="sign-sub door-event">{event ? event.event.title : story ? "Fires, storms, quakes and volcanoes" : "Looking for today's events…"}</span></span>
        </button>
      </div>
      <p className="invitation-line" role="status">{message ?? (finding ? "Finding your location…" : "Or touch anywhere on Earth.")}</p>
      <button type="button" className="tile-button icon-only" onClick={onDismiss} aria-label="Not now" title="Not now"><Icon name="close" size={16} /></button>
    </section>
  );
}
