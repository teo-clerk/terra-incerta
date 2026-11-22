// Console mode's heads-up display: where the view is centred, how high the camera is, the clock to the second, and the
// looks to choose from (also on the number keys while the globe has the focus): the styled ones, then the measured.

import { Cartesian2, Cartographic, type CesiumWidget } from "@cesium/engine";
import { useEffect, useState } from "react";
import { LOOKS, lookById, lookKindWords, type LookId } from "../looks/looks";
import { heightWords, latLonWords, utcWords } from "./hudWords";

type Props = {
  viewer: CesiumWidget | null;
  at: Date;
  look: LookId | null;
  /** Whether a look can be chosen (a measured look needs its layer in the registry). */
  offered: (look: LookId) => boolean;
  onLook: (look: LookId | null) => void;
};

/** Readouts change at most this often while the camera moves. */
const READ_EVERY_MS = 200;
const CHOICES: readonly { id: LookId | null; name: string; key: string }[] = [{ id: null, name: "None", key: "0" }, ...LOOKS];

type View = { centre: string; height: string };

function readView(viewer: CesiumWidget): View {
  const { scene, camera, canvas } = viewer;
  const hit = camera.pickEllipsoid(new Cartesian2(canvas.clientWidth / 2, canvas.clientHeight / 2), scene.globe.ellipsoid);
  const where = hit ? Cartographic.fromCartesian(hit) : undefined;
  const centre = where ? latLonWords((where.latitude * 180) / Math.PI, (where.longitude * 180) / Math.PI) : "Off the Earth";
  return { centre, height: heightWords(camera.positionCartographic.height / 1000) };
}

function useView(viewer: CesiumWidget | null): View | null {
  const [view, setView] = useState<View | null>(null);
  useEffect(() => {
    if (!viewer) return;
    let last = 0;
    return viewer.scene.postRender.addEventListener(() => {
      const now = performance.now();
      if (now - last < READ_EVERY_MS) return;
      last = now;
      const next = readView(viewer);
      setView((v) => (v && v.centre === next.centre && v.height === next.height ? v : next));
    });
  }, [viewer]);
  return view;
}

export function ConsoleHud({ viewer, at, look, offered, onLook }: Props) {
  const view = useView(viewer);
  const chosen = look ? lookById(look) : undefined;
  return (
    <section className="console-hud" aria-label="Console">
      <dl className="hud-readouts">
        <div><dt>Centre</dt><dd>{view?.centre ?? "–"}</dd></div>
        <div><dt>Height</dt><dd>{view?.height ?? "–"}</dd></div>
        <div><dt>Clock</dt><dd>{utcWords(at)}</dd></div>
      </dl>
      <fieldset className="hud-looks">
        <legend>Look</legend>
        {CHOICES.map((c) => {
          const unavailable = c.id !== null && !offered(c.id);
          const noteId = `hud-look-${c.key}-note`;
          return (
            <label key={c.key} className="hud-look">
              <input type="radio" name="console-look" checked={look === c.id} disabled={unavailable}
                aria-describedby={unavailable ? noteId : undefined} onChange={() => onLook(c.id)} />
              <span className="hud-look-name">{c.name}</span>
              {unavailable ? <span className="hud-look-note" id={noteId}>not loaded</span> : <kbd aria-hidden="true">{c.key}</kbd>}
            </label>
          );
        })}
      </fieldset>
      {/* Here too, since the corner's plate gives way to an open drawer. */}
      {chosen && <p className="hud-look-what">{lookKindWords(chosen)}</p>}
    </section>
  );
}
