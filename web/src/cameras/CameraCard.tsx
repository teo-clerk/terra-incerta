// A road camera's card (fusion phase 8, stage 2): its road and place, its views, and the chosen view's newest
// picture, asked of Digitraffic only now and only for that view (privacy review, docs/plans/2026-11-fusion-phase8.md).
// Opened from a shared link, it waits for a press first. No timer asks again: "Newest picture" does, when pressed.
// The picture is shown from a blob URL that is let go once it is off the screen, and nothing of it is kept.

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
  /** Opened from a shared link: the picture waits for a press, as nothing is asked of another host unpressed. */
  waitForPress: boolean;
  now: Date;
  onTurnOn: () => void;
  onBack: (() => void) | null;
  onClose: () => void;
};

type Shown = { url: string; takenMs: number | null };
type PictureState = { shown: Shown | null; loading: boolean; error: string | null };

const CREDIT = "Source: Fintraffic / digitraffic.fi, license CC 4.0 BY.";
const HOST = "weathercam.digitraffic.fi";

/** A failure in words: the picture check's own sentences, or the network's refusal said plainly. */
function failureWords(e: unknown): string {
  if (e instanceof TypeError) return "Digitraffic's picture host did not answer.";
  return e instanceof Error ? e.message : "The picture did not come.";
}

/** The view's newest picture, asked once on mount and again on each `ask()`. The last picture stays on screen until
 * the next one replaces it; its blob URL is let go after it has left the screen (or on unmount). */
function usePicture(viewId: string): { state: PictureState; ask: () => void } {
  const [asked, setAsked] = useState(0);
  const [state, setState] = useState<PictureState>({ shown: null, loading: true, error: null });
  useEffect(() => {
    const stop = new AbortController();
    fetchPicture(viewId, stop.signal).then((p) => {
      if (stop.signal.aborted) return;
      setState({ shown: { url: URL.createObjectURL(p.blob), takenMs: p.takenMs }, loading: false, error: null });
    }, (e: unknown) => {
      if (!stop.signal.aborted) setState((s) => ({ ...s, loading: false, error: failureWords(e) }));
    });
    return () => stop.abort();
  }, [viewId, asked]);
  const url = state.shown?.url;
  useEffect(() => (url ? () => URL.revokeObjectURL(url) : undefined), [url]);
  const ask = () => { setState((s) => ({ ...s, loading: true, error: null })); setAsked((n) => n + 1); };
  return { state, ask };
}

function ViewPicture({ camera, view, now }: { camera: Camera; view: number; now: Date }) {
  const { state, ask } = usePicture(camera.views[view]);
  const [broken, setBroken] = useState<string | null>(null);
  const label = viewLabel(view, camera.views.length);
  const shown = state.shown && state.shown.url !== broken ? state.shown : null;
  const error = state.error ?? (state.shown && !shown ? "The picture could not be shown." : null);
  const status = state.loading ? "Asking Digitraffic for the newest picture…" : error ?? (shown ? takenWords(shown.takenMs, now) : "");
  return (
    <div className="camera-view" aria-busy={state.loading}>
      {shown && (
        <img src={shown.url} alt={`The newest picture from road camera ${cameraTitle(camera)}, ${label.toLowerCase()}.`}
          width={1280} height={720} onError={() => setBroken(shown.url)} />
      )}
      {/* One live region, always there; only its words change, so a new picture or a failure is heard. */}
      <p className={error ? "caveat" : "camera-when"} role="status">{status}</p>
      <div className="card-actions">
        {/* Not disabled while asking (a disabled button may lose the keyboard's focus): a press then does nothing. */}
        <button type="button" className="link-button" aria-disabled={state.loading}
          onClick={() => { if (state.loading) return; setBroken(null); ask(); }}>
          {error ? "Try again" : "Newest picture"}
        </button>
      </div>
    </div>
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

export function CameraCard({ id, camera, on, waitForPress, now, onTurnOn, onBack, onClose }: Props) {
  const [view, setView] = useState(0);
  const [pressed, setPressed] = useState(!waitForPress);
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
      sub="A road weather camera: it watches the road's surface and the weather, about one picture every 10 minutes.">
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
      {pressed ? <ViewPicture key={camera.views[view]} camera={camera} view={view} now={now} /> : (
        <div className="card-actions">
          <p className="card-plain">Opened from a link. Showing its picture asks {HOST}, which sees your IP address and which camera.</p>
          <button type="button" className="tile-button" onClick={() => setPressed(true)}>Show its newest picture</button>
        </div>
      )}
      {!on && <CamerasOff onTurnOn={onTurnOn} />}
      <Deeper title="How sure">
        <p>
          The picture is the newest Digitraffic holds for this view, asked by your browser of {HOST} when you open the card,
          choose another view or press &ldquo;Newest picture&rdquo;; it sees your IP address and which camera and view. This
          site keeps no picture, and nothing asks again by itself.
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
