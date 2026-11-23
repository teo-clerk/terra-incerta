// A road camera's card (fusion phase 8, stage 2): its road and place, its views, and the chosen view's newest
// picture, asked of Digitraffic only now and only for that view (privacy review, docs/plans/2026-11-fusion-phase8.md).
// No timer asks again: "Newest picture" does, when pressed. The picture is shown from a blob URL that is let go when
// the view changes or the card closes, and nothing of it is kept.

import { useEffect, useState } from "react";
import { Card, Deeper } from "../ui/Card";
import type { Camera, LoadedCameras } from "./file";
import { fetchPicture } from "./picture";
import { cameraTitle, takenWords, viewLabel } from "./words";

type Props = {
  id: string;
  cameras: LoadedCameras;
  camera: Camera | null;
  /** Whether the cameras' switch is on (a card reached by Back, or a link, may outlive it). */
  on: boolean;
  now: Date;
  onTurnOn: () => void;
  onBack: (() => void) | null;
  onClose: () => void;
};

type PictureState =
  | { kind: "loading" }
  | { kind: "ready"; url: string; takenMs: number | null }
  | { kind: "failed"; message: string };

const CREDIT = "Source: Fintraffic / digitraffic.fi, license CC 4.0 BY.";

/** The view's newest picture, asked once per view and per press of "Newest picture" (`asked`). */
function usePicture(viewId: string, asked: number): PictureState {
  const [state, setState] = useState<PictureState>({ kind: "loading" });
  useEffect(() => {
    const stop = new AbortController();
    let url: string | null = null;
    setState({ kind: "loading" });
    fetchPicture(viewId, stop.signal).then((p) => {
      if (stop.signal.aborted) return;
      url = URL.createObjectURL(p.blob);
      setState({ kind: "ready", url, takenMs: p.takenMs });
    }, (e: unknown) => {
      if (!stop.signal.aborted) setState({ kind: "failed", message: e instanceof Error ? e.message : "The picture did not come." });
    });
    return () => { stop.abort(); if (url) URL.revokeObjectURL(url); };
  }, [viewId, asked]);
  return state;
}

function ViewPicture({ camera, view, now }: { camera: Camera; view: number; now: Date }) {
  const [asked, setAsked] = useState(0);
  const [broken, setBroken] = useState(false);
  const picture = usePicture(camera.views[view], asked);
  const again = () => { setBroken(false); setAsked((n) => n + 1); };
  const label = viewLabel(view, camera.views.length);
  if (picture.kind === "loading") return <p className="card-plain" role="status">Asking Digitraffic for the newest picture…</p>;
  if (picture.kind === "failed" || broken) {
    const why = picture.kind === "failed" ? picture.message : "The picture could not be shown.";
    return <p className="caveat" role="status">{why} <button type="button" className="link-button" onClick={again}>Try again</button></p>;
  }
  return (
    <figure className="camera-picture">
      <img src={picture.url} alt={`The newest picture from road camera ${cameraTitle(camera)}, ${label.toLowerCase()}.`}
        width={1280} height={720} onError={() => setBroken(true)} />
      <figcaption>
        {takenWords(picture.takenMs, now)}{" "}
        <button type="button" className="link-button" onClick={again}>Newest picture</button>
      </figcaption>
    </figure>
  );
}

/** A card reached while the cameras are off: says so, and turns them on (their list is this site's). */
function CamerasOff({ onTurnOn }: { onTurnOn: () => void }) {
  return (
    <p className="card-plain">
      The road cameras are off, so this one is not drawn.{" "}
      <button type="button" className="link-button" onClick={onTurnOn}>Turn the road cameras on</button>
    </p>
  );
}

export function CameraCard({ id, camera, on, now, onTurnOn, onBack, onClose }: Props) {
  const [view, setView] = useState(0);
  if (!camera) {
    return (
      <Card cardKey={`cam-${id}`} kicker="Road camera" title={`Road camera ${id}`} onBack={onBack} onClose={onClose}
        sub="Not in the cameras' list: Fintraffic may have taken it away, for now or for good.">
        <p className="card-plain small faint">{CREDIT}</p>
      </Card>
    );
  }
  const n = camera.views.length;
  return (
    <Card cardKey={`cam-${id}`} kicker="Road camera · Fintraffic" title={cameraTitle(camera)} onBack={onBack} onClose={onClose}
      sub="A road weather camera: it watches the road's surface and the weather, one picture every 10 minutes.">
      {n > 1 && (
        <fieldset className="scene-modes">
          <legend className="visually-hidden">Which view</legend>
          {camera.views.map((v, i) => (
            <label key={v}>
              <input type="radio" name={`cam-view-${id}`} checked={view === i} onChange={() => setView(i)} />
              {viewLabel(i, n).replace(/ of \d+$/, "")}
            </label>
          ))}
        </fieldset>
      )}
      <ViewPicture key={camera.views[view]} camera={camera} view={view} now={now} />
      {!on && <CamerasOff onTurnOn={onTurnOn} />}
      <Deeper title="How sure">
        <p>
          The picture is the newest Digitraffic holds for this view, asked only now, by your browser, of weathercam.digitraffic.fi,
          which sees your IP address and which camera and view you opened. This site keeps no picture, and nothing asks again
          by itself.
        </p>
        <p>
          The time is the one Digitraffic&rsquo;s server gives the picture. The views are numbered because the cameras&rsquo; list
          does not name them; the picture&rsquo;s own caption says where it looks.
        </p>
        <p className="small faint">{CREDIT}</p>
      </Deeper>
    </Card>
  );
}
