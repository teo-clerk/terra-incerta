// A fire card's pictures: on request, the newest clear Sentinel-2 picture since the fire was first reported and one
// from before it on the same tile, side by side on the globe or as burn severity, with the burned area counted over
// the whole box and what the comparison cannot tell.

import { useRef } from "react";
import { ageText, formatDate, formatTime, daysBetween } from "../lib/format";
import { Deeper } from "../ui/Card";
import { Icon } from "../ui/Icon";
import { PAIR_MODE_ORDER, type Mode } from "./bands";
import type { Found } from "./find";
import { burnedKm2, SEVERITY, shareKm2 } from "./severity";
import type { BurnState, PairView } from "./usePair";
import { SPLIT_INPUT_ID } from "./SplitHandle";
import { useSceneReading } from "./useScene";
import { ViewSwitch } from "./ViewSwitch";
import { areaRows, km2Text, meterText, MODE_WORDS, pairDatesText, percentText, sizeText } from "./words";

type Props = {
  view: PairView;
  /** The fire's last reported place, for the value there (phones have no cursor). */
  point: { lat: number; lon: number };
  firstReport: Date;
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
        <Icon name="camera" size={20} /><span>See before and after at 10 m</span>
      </button>
      <p className="sheet-small">
        Finds the newest clear Sentinel-2 picture since the fire was first reported, and the newest clear one of the same
        tile from up to 60 days before it, and lays them side by side on the globe. Element 84 Earth Search receives a box
        about 20 km across around its last report ({boxText}) and the two date ranges; it and Amazon&apos;s archive see your
        IP address, as any site does, and the archive sees which parts of the pictures you look at.
      </p>
    </div>
  );
}

function Side({ label, found }: { label: string; found: Found }) {
  const { scene, clear } = found;
  return (
    <>
      <dt>{label}</dt>
      <dd title={`${formatTime(scene.taken)} UTC`}>{scene.satellite} · {formatDate(scene.taken)} · {percentText(clear)} clear</dd>
    </>
  );
}

function BurnSummary({ burn, onRetry }: { burn: BurnState; onRetry: () => void }) {
  if (burn.kind === "idle") return null;
  if (burn.kind === "measuring") return <p className="sheet-small">Measuring the burned area over the whole box…</p>;
  if (burn.kind === "error") {
    return (
      <>
        <p className="sheet-small error-text" role="alert">The burned area could not be measured: {burn.message}.</p>
        <div className="card-actions"><button type="button" className="tile-button" onClick={onRetry}>Measure again</button></div>
      </>
    );
  }
  const { area: { counts, resM }, regionKm2 } = burn;
  const rows = areaRows(counts, regionKm2);
  const swatch = (i: number) => `rgba(${SEVERITY[i].rgb.join(", ")}, ${SEVERITY[i].alpha / 255})`;
  return (
    <div className="burn">
      <p className="burn-total"><span className="plate-label">Burned, at any severity</span> <strong className="mono">{km2Text(burnedKm2(counts, regionKm2))}</strong> of the {km2Text(regionKm2)} box</p>
      <table className="burn-table">
        <caption className="visually-hidden">Area of each burn severity class over the box</caption>
        <tbody>
          {rows.map((r) => (
            <tr key={r.index}><th scope="row"><span className="ink" style={{ background: swatch(r.index) }} aria-hidden="true" />{r.label}</th><td className="mono">{km2Text(r.km2)}</td></tr>
          ))}
        </tbody>
      </table>
      <p className="sheet-small">
        Counted at 250,000 points over the box, on the files&apos; {Math.round(resM)} m overviews. {km2Text(shareKm2(counts.noEvidence, counts, regionKm2))} had
        no evidence in one picture or the other (cloud, shadow, smoke the mask calls cloud); {km2Text(shareKm2(counts.notMeasured, counts, regionKm2))} is water, snow or outside the pictures.
      </p>
    </div>
  );
}

function HowSure() {
  return (
    <Deeper title="How it works, and how sure">
      <p>
        Both pictures are ESA&apos;s Level-2A surface reflectance from the same tile, so each pixel is the same ground in
        both. The burn ratio compares narrow near-infrared light, which healthy leaves reflect, with shortwave infrared,
        which bare, charred ground reflects; its drop between the two dates is sorted into the classes Key and Benson
        drew for the US Forest Service.
      </p>
      <p>
        Those thresholds come from Landsat in forests of the western United States: other vegetation, and Sentinel-2&apos;s
        slightly different bands, shift them, so treat the classes as a guide, not a field survey. Anything else that
        changes leaves between the dates counts too: a harvest, a drought, the turn of the season. Thick smoke, and
        flames bright enough to saturate the sensor, are often masked as cloud or defects, so ground still burning may
        be missed, and the mask sometimes takes a fresh, charcoal-dark scar for shadow or water, which leaves it hatched or
        undrawn rather than counted: the burned area is a floor, not a ceiling. The feed&apos;s reported size is the incident&apos;s own figure, not what was measured here, and a large fire
        may run beyond the box.
      </p>
      <p className="sheet-small">Contains modified Copernicus Sentinel data, processed by ESA; via Element 84 Earth Search on AWS (open data, no key).</p>
    </Deeper>
  );
}

function burnAnnouncement(burn: BurnState): string {
  if (burn.kind === "measuring") return " Measuring the burned area.";
  if (burn.kind === "done") return ` Burned, at any severity: ${km2Text(burnedKm2(burn.area.counts, burn.regionKm2))} of the ${km2Text(burn.regionKm2)} box.`;
  return "";
}

/** What the status line says, so a screen reader hears each step: found, the view, the burned area, a stop. */
function announcement(view: PairView): string {
  const { state, progress } = view;
  if (state.kind === "searching") return "Searching Sentinel-2 for a clear picture since the fire was first reported, and one from before it.";
  if (state.kind === "none") return "No clear pair of Sentinel-2 pictures of this fire.";
  if (state.kind !== "ready") return "";
  const found = `Pictures from ${formatDate(state.before.scene.taken)} and ${formatDate(state.after.scene.taken)}, in ${MODE_WORDS[view.mode].label.toLowerCase()}.`;
  const burn = view.mode === "severity" ? burnAnnouncement(view.burn) : "";
  const stop = progress.budgetHit ? " Stopped at this fire's byte allowance." : progress.failing ? " Some parts failed to load." : "";
  return found + burn + stop;
}

/** The divider is on the globe, far from the card in the tab order: this sends focus to it. */
function DividerHint() {
  const focusDivider = () => document.getElementById(SPLIT_INPUT_ID)?.focus();
  return (
    <p className="sheet-small">
      Drag the white divider on the globe: the picture before is to its left, after to its right.{" "}
      <button type="button" className="link-button" onClick={focusDivider}>Move it with the keys</button>
    </p>
  );
}

function Ready({ view, point, firstReport, onFly, onMoment, onMode }: Omit<Props, "boxText" | "onAsk" | "onRetry">) {
  const { state, progress, hidden, mode } = view;
  const reading = useSceneReading(view, point);
  if (state.kind !== "ready") return null;
  const { before, after } = state;
  return (
    <div className="scene">
      <dl className="pair-list">
        <Side label="Before" found={before} />
        <Side label="After" found={after} />
      </dl>
      <p className="sheet-small">{pairDatesText(before.scene.taken, after.scene.taken, firstReport)} The newer is {ageText(daysBetween(after.scene.taken, new Date()))} old.</p>
      {/* Fly in stays put while the clock hides a picture, so a focused button is never taken away. */}
      {hidden.after && (
        <p className="scene-hidden">
          Hidden while the clock is before the picture after was taken.{" "}
          <button type="button" className="link-button" onClick={onMoment}>Go to that moment</button>
        </p>
      )}
      <div className="card-actions"><button type="button" className="tile-button" onClick={onFly}><Icon name="pin" size={16} /> Fly in</button></div>
      <ViewSwitch order={PAIR_MODE_ORDER} available={view.modes} chosen={mode} asked={view.askedMode} whose="These pictures" onMode={onMode} />
      <p className="sheet-small">{MODE_WORDS[mode].what}</p>
      {mode !== "severity" && <DividerHint />}
      {mode === "severity" && <BurnSummary burn={view.burn} onRetry={view.remeasure} />}
      {reading && <p className="scene-reading"><span className="plate-label">At the last report</span> {reading}</p>}
      <p className="scene-meter mono">{meterText(progress.bytes, progress.files, progress.tiles)}</p>
      {progress.budgetHit && <p className="sheet-small">Stopped at the {sizeText(progress.budget)} this page allows itself for one fire. Close and reopen the card to start again.</p>}
      {progress.failing && <p className="sheet-small error-text">Some parts of the pictures failed to load; the globe shows what arrived.</p>}
      <HowSure />
    </div>
  );
}

function Body(props: Props & { onRetry: () => void }) {
  const { view, boxText, onAsk, onRetry } = props;
  const { state } = view;
  if (state.kind === "idle") return <Ask boxText={boxText} onAsk={onAsk} />;
  if (state.kind === "searching") return <div className="scene-searching" aria-busy="true"><span>Searching Sentinel-2 for a clear picture since the first report, and one from before it…</span></div>;
  if (state.kind === "error") {
    return (
      <div className="scene">
        <p className="sheet-small error-text" role="alert">The Sentinel-2 archive could not be read: {state.message}. Nothing is shown rather than a guess.</p>
        <div className="card-actions"><button type="button" className="tile-button" onClick={onRetry}>Try again</button></div>
      </div>
    );
  }
  if (state.kind === "none") {
    // Nothing listed is a different answer from nothing clear: the archive has no picture of here since then at all.
    if (state.missing === "after" && state.listed.after === 0) {
      return (
        <p className="sheet-small">
          The Sentinel-2 archive lists no picture of here taken since the first report yet, so there is no picture after to
          show. Passes reach the archive within a day or so; it may hold one later.
        </p>
      );
    }
    return state.missing === "after" ? (
      <p className="sheet-small">
        No Sentinel-2 picture since the first report is clear enough here yet: {state.listed.after} listed, {state.screened} cloud
        masks read. The mask calls thick smoke cloud, and a fire reported in the last few days may not have been passed over.
      </p>
    ) : (
      <p className="sheet-small">
        No clear picture of the same tile from the 60 days before the first report ({state.listed.before} listed), so there is
        nothing to compare the picture after with.
      </p>
    );
  }
  return <Ready {...props} />;
}

export function PairSection(props: Props) {
  // One element that stays put, so focus moves here rather than falling to the page as buttons are replaced.
  const box = useRef<HTMLDivElement>(null);
  const keepFocus = (act: () => void) => () => { act(); requestAnimationFrame(() => box.current?.focus({ preventScroll: true })); };
  return (
    <div ref={box} tabIndex={-1} className="scene-box">
      <p className="visually-hidden" role="status">{announcement(props.view)}</p>
      <Body {...props} onAsk={keepFocus(props.onAsk)} onMoment={keepFocus(props.onMoment)} onRetry={keepFocus(props.view.retry)} />
    </div>
  );
}
