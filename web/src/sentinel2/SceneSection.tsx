// The point card's live picture: on request, the newest clear Sentinel-2 scene of the place, streamed from the
// Copernicus archive and laid on the globe at 10 m. The card says when it was taken, how clear it is by its own
// cloud mask, how many bytes it has cost, and what it cannot show.

import { useRef } from "react";
import { ageText, formatDate, formatTime, daysBetween } from "../lib/format";
import { Deeper } from "../ui/Card";
import { Icon } from "../ui/Icon";
import { finestM, MODE_ORDER, type Mode } from "./bands";
import { ViewSwitch } from "./ViewSwitch";
import { BOX_KM, WIDE_KM } from "./stac";
import { useSceneReading, type SceneView } from "./useScene";
import { meterText, MODE_WORDS, percentText, servedText, sizeText } from "./words";

type Props = {
  view: SceneView;
  /** The card's point, for the value there (phones have no cursor to hover with). */
  point: { lat: number; lon: number };
  /** The box Earth Search would receive, for the consent line. */
  boxText: string;
  onAsk: () => void;
  onFly: () => void;
  onMoment: () => void;
  onMode: (mode: Mode) => void;
};

function Ask({ boxText, onAsk }: { boxText: string; onAsk: () => void }) {
  return (
    <div className="photo-ask">
      <button type="button" className="sign-button small" onClick={onAsk}>
        <Icon name="camera" size={20} /><span>See it at 10 m</span>
      </button>
      <p className="sheet-small">
        The newest clear Sentinel-2 picture, laid on the globe. Asking for it sends a box about 20 km across around here,
        and your IP address, to Element 84 and Amazon.
      </p>
      <Deeper title="What exactly is sent"><p>
        Streams the newest cloud-free Sentinel-2 picture of here from the Copernicus archive on AWS and lays it on the
        globe. Element 84 Earth Search receives a box about 20 km across ({boxText}); it and Amazon&apos;s archive see your
        IP address, as any site does, and the archive sees which parts of the picture you look at.
      </p></Deeper>
    </div>
  );
}

function HowSure() {
  return (
    <Deeper title="How it works, and how sure">
      <p>
        These are ESA&apos;s own Level-2A files, surface reflectance corrected for the atmosphere, read straight out of
        files of 30 to 260 MB: your browser asks for only the byte ranges it needs; background threads inflate each
        piece of a file once, project it and compute the vegetation index or the infrared picture, and your graphics
        card drapes the result on the globe. Where the scene has no pixels, the picture is left see-through, never
        black.
      </p>
      <p>
        The scene is chosen by its own cloud mask (the scene classification layer) over this place, not by the cloud
        cover of the whole 110 km tile. That mask misses thin cirrus and smoke, and can mistake salt flats and snow
        for cloud. Clouds are real in true colour and infrared; the vegetation view hatches them, since an index of a
        cloud says nothing about the ground. NDVI saturates over dense forest and reads bright soil a little high.
      </p>
      <p>
        Where a place lies across tiles of one pass, the tiles are joined: the one covering most is drawn on top and
        decides the overlap. Each tile is corrected for the atmosphere on its own, so two tiles of the same moment can
        differ in haze; a straight line across the picture is where they meet, not something on the ground.
      </p>
      <p className="sheet-small">Contains modified Copernicus Sentinel data, processed by ESA; via Element 84 Earth Search on AWS (open data, no key).</p>
    </Deeper>
  );
}

/** What a screen reader hears as the section changes; the visible text says the same at more length. */
function announcement(view: SceneView): string {
  const { state, hidden, wide } = view;
  const here = wide ? `the ${WIDE_KM} km around here` : "here";
  if (state.kind === "searching") return `Searching 90 days of Sentinel-2 for a clear view of ${here}.`;
  if (state.kind === "none") return `No clear Sentinel-2 picture of ${here} in the last 90 days.${wide ? ` Back to ${BOX_KM} km returns to the smaller box.` : ""}`;
  if (state.kind !== "ready") return "";
  const { scene, clear } = state.found;
  const where = hidden ? "It is hidden while the clock is before it." : `It is on the globe, in ${MODE_WORDS[view.mode].label.toLowerCase()}.`;
  return `Found a ${scene.satellite} picture of ${formatDate(scene.taken)}${wide ? `, ${here}` : ""}, ${percentText(clear)} clear. ${where}`;
}

type BodyProps = { view: SceneView; point: { lat: number; lon: number }; boxText: string; ask: () => void; onFly: () => void; moment: () => void;
  onMode: (mode: Mode) => void; widen: (on: boolean) => void };

/** The wider view and the way back: a fresh search of a box three times across, sent only when pressed. */
function WideToggle({ wide, widen }: { wide: boolean; widen: (on: boolean) => void }) {
  return wide
    ? <button type="button" className="tile-button" onClick={() => widen(false)}>Back to {BOX_KM} km</button>
    : <button type="button" className="tile-button" onClick={() => widen(true)} title={`Sends Earth Search a box about ${WIDE_KM} km across instead`}>Wider view ({WIDE_KM} km)</button>;
}

function Body({ view, point, boxText, ask, onFly, moment, onMode, widen }: BodyProps) {
  const { state } = view;
  if (state.kind === "idle") return <Ask boxText={boxText} onAsk={ask} />;
  if (state.kind === "searching") return <div className="scene-searching" aria-busy="true"><span>Searching 90 days of Sentinel-2 for a clear view of here…</span></div>;
  if (state.kind === "error") {
    return (
      <div className="scene">
        <p className="sheet-small error-text" role="alert">The Sentinel-2 archive could not be read: {state.message}. Nothing is shown rather than a guess.</p>
        <div className="card-actions"><button type="button" className="tile-button" onClick={view.retry}>Try again</button></div>
      </div>
    );
  }
  if (state.kind === "none") {
    return (
      <>
        <p className="sheet-small">
          No Sentinel-2 picture from the last 90 days is clear enough {view.wide ? `over the ${WIDE_KM} km around here` : "here"}: {state.listed} scenes
          listed, the cloud masks of {state.screened} read. Some places stay under cloud for weeks.
        </p>
        {view.wide && <div className="card-actions"><WideToggle wide widen={widen} /></div>}
      </>
    );
  }
  return <Ready view={view} point={point} onFly={onFly} moment={moment} onMode={onMode} widen={widen} />;
}

function Ready({ view, point, onFly, moment, onMode, widen }: Omit<BodyProps, "boxText" | "ask">) {
  const { state, progress, hidden } = view;
  const reading = useSceneReading(view, point);
  if (state.kind !== "ready") return null;
  const { scene, scenes, clear, coverage, unclassified } = state.found;
  const nativeM = finestM(scene, view.mode);
  const served = servedText(progress.finestM, nativeM);
  return (
    <div className="scene">
      <p className="scene-when">
        <strong>{scene.satellite} · {formatDate(scene.taken)} · {formatTime(scene.taken)} UTC</strong>
        {/* Its age is real time, not the globe's clock, which may be held at the moment it was taken. */}
        <span>{ageText(daysBetween(scene.taken, new Date()))} ago · {percentText(clear)} of this view clear in the scene&apos;s own cloud mask
          {coverage < 0.98 && <>, which covers {percentText(coverage)} of it</>}
          {unclassified >= 0.05 && <> ({percentText(unclassified)} unclassified, counted as clear)</>}.
          {scenes.length > 1 && <> Joined from the {scenes.length} neighbouring tiles of this pass that cover it.</>}</span>
      </p>
      {/* Fly in stays put while the clock hides the picture, so a focused button is never taken away. */}
      {hidden && (
        <p className="scene-hidden">
          Hidden while the clock is before the moment it was taken.{" "}
          <button type="button" className="link-button" onClick={moment}>Go to that moment</button>
        </p>
      )}
      <div className="card-actions">
        <button type="button" className="tile-button" onClick={onFly}><Icon name="pin" size={16} /> Fly in</button>
        <WideToggle wide={view.wide} widen={widen} />
      </div>
      <ViewSwitch order={MODE_ORDER} available={view.modes} chosen={view.mode} asked={view.askedMode} whose="This scene" onMode={onMode} />
      <p className="sheet-small">{MODE_WORDS[view.mode].what}</p>
      {reading && <p className="scene-reading"><span className="plate-label">At the point</span> {reading}</p>}
      <p className="scene-meter mono">{meterText(progress.bytes, progress.files, progress.tiles)}</p>
      {served && <p className="sheet-small">{served}.</p>}
      {progress.budgetHit && <p className="sheet-small">Stopped at the {sizeText(progress.budget)} this page allows itself for one picture. Close and reopen the card to start again.</p>}
      {progress.failing && <p className="sheet-small error-text">Some parts of the picture failed to load; the globe shows what arrived.</p>}
      <HowSure />
    </div>
  );
}

export function SceneSection({ view, point, boxText, onAsk, onFly, onMoment, onMode }: Props) {
  // One element that stays put: the buttons that start or move the picture are replaced as it changes, so focus
  // moves here rather than falling to the page.
  const box = useRef<HTMLDivElement>(null);
  const keepFocus = (act: () => void) => () => { act(); requestAnimationFrame(() => box.current?.focus({ preventScroll: true })); };
  return (
    <div ref={box} tabIndex={-1} className="scene-box">
      <p className="visually-hidden" role="status">{announcement(view)}</p>
      <Body view={view} point={point} boxText={boxText} ask={keepFocus(onAsk)} onFly={onFly} moment={keepFocus(onMoment)} onMode={onMode}
        widen={(on) => keepFocus(() => view.setWide(on))()} />
    </div>
  );
}


