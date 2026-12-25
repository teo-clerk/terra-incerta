// The Layers drawer: every layer grouped by the role it plays. Each row says the day it shows and its pixel size;
// one tap deeper, what it is, who made it, under what licence and how old it is (R1). In a stack of pictures the
// top of the list draws on top.

import type { ReactNode } from "react";
import { hostOf, mayAsk, press } from "../layers/ask";
import { exclusiveGroup, listed, partsOf } from "../layers/choice";
import { dayWords, shownWords, tokenWords, type Shown } from "../layers/days";
import { madeOn } from "../layers/thumbs";
import { titleParts } from "../layers/titleParts";
import { ageText, formatDate, layerAge, resolutionText } from "../lib/format";
import type { Category, Layer } from "../lib/types";
import { groove } from "../ui/groove";
import { OriginBadge, safeHref } from "../ui/OriginBadge";
import { DETAIL_LAYER } from "./detail";
import { LayerThumb } from "./LayerThumb";

type Props = {
  layers: Layer[];
  enabled: Record<string, boolean>;
  opacity: Record<string, number>;
  failing: Record<string, boolean>;
  shown: Record<string, Shown>;
  loading: Record<string, string>;
  /** Satellite names by NORAD number, for the "made by" links. */
  satelliteNames: Record<number, string>;
  /** A layer the console's measured look holds on: its switch shows on and is locked, with a note. */
  held?: string | null;
  onToggle: (id: string, on: boolean) => void;
  onOpacity: (id: string, value: number) => void;
  onSatellite: (norad: number) => void;
  /** Rows after the registry's groups (the sky). */
  children?: ReactNode;
  /** The clock's time, against which a frame layer's frame is told. */
  clockMs?: number;
};

// A long note shows one line (`short`) and keeps its whole text, word for word, one tap deeper.
const GROUPS: { category: Category; title: string; note: string; short?: string }[] = [
  { category: "overlay", title: "Read on top", short: "Measured, drawn over the picture, one at a time",
    note: "Something measured, drawn over the picture, one at a time. Each follows the clock's day: open the clock and drag its time back to see last week." },
  { category: "base", title: "The picture underneath", short: "Photographs of the whole Earth, one at a time",
    note: "Photographs of the whole Earth, stitched from many passes. The day's pictures follow the clock, one at a time." },
  { category: "map", title: "Names and borders", note: "So you always know where you are." },
  { category: "night", title: "At night", note: "Shown only where it is night now." },
];

function dateText(layer: Layer, shown: Shown | undefined, loading: string | undefined, clockMs?: number): string {
  if (loading) return `loading ${tokenWords(loading)}…`;
  if (layer.live) return `checked ${layer.data_date}, live service`;
  if (layer.tiles.temporal === "daily") return shown ? `${dayWords(shown)} (UTC)` : "follows the clock";
  if (layer.tiles.temporal === "subdaily") return shown ? shownWords(shown, clockMs) : "follows the clock, frame by frame";
  return `${layer.data_date} (${ageText(layerAge(layer).ageDays)} old)`;
}

function MadeBy({ norads, names, onSatellite }: { norads: number[]; names: Record<number, string>; onSatellite: (n: number) => void }) {
  return (
    <>
      {norads.map((n, i) => (
        <span key={n}>{i > 0 && ", "}<button type="button" className="link-button" onClick={() => onSatellite(n)}>{names[n] ?? `NORAD ${n}`}</button></span>
      ))}
    </>
  );
}

type CardProps = {
  layer: Layer; on: boolean; alpha: number; isFailing: boolean; date: string; names: Record<number, string>;
  /** The group note's id, for switches that are one at a time. */
  describedBy?: string;
  /** Held on by the console's measured look: the switch is locked, and says why. */
  isHeld?: boolean;
  onToggle: (on: boolean) => void; onOpacity: (v: number) => void; onSatellite: (n: number) => void;
};

function LayerCard({ layer, on, alpha, isFailing, date, names, describedBy, isHeld = false, onToggle, onOpacity, onSatellite }: CardProps) {
  const inputId = `layer-${layer.id}`;
  const heldId = `${inputId}-held`;
  const askId = `${inputId}-asks`;
  // A new host is named beside its switch before it is pressed: pressing it is the visitor's leave to ask that host.
  // The line beside the switch is short; its whole sentence opens the row's disclosure.
  const asks = layer.ask_first ? hostOf(layer) : null;
  const asking = on && mayAsk(layer);
  const asksLine = asking ? `Asking ${asks} while on` : `Asks ${asks} only when on`;
  const asksSentence = asking ? `Your browser is asking ${asks} for these pictures.` : `Turning this on asks ${asks} for its pictures; until then your browser does not contact it.`;
  const licenceHref = safeHref(layer.licence_url);
  const { stale } = layerAge(layer);
  // Drawn by the page from a bundled file, not tiles: no opacity, and a failure means the file, not a provider.
  const drawn = layer.tiles.type === "none";
  const where = layer.lighting === "night" ? "Night side only" : layer.lighting === "day" ? "Sunlit side only" : null;
  // The page's own names and borders are held back on the landing globe (globe/reveal.ts): say when they appear.
  const summary = [date, layer.resolution_m ? `${resolutionText(layer.resolution_m)} pixels` : null,
    drawn ? "shown as you come closer, and while this list is open" : null,
    layer.id === DETAIL_LAYER ? "comes in by itself when you are close, over the Sentinel-2 mosaic" : null].filter(Boolean).join(" · ");
  // The source and pixel size in a title's bracket are drawn quieter; the label's text, and so its name, is unchanged.
  const title = titleParts(layer.title);
  return (
    <li className={on ? "layer-card on" : "layer-card"}>
      <div className="layer-title">
        <input id={inputId} type="checkbox" className="switch" checked={on} disabled={isHeld}
          aria-describedby={[asks ? askId : null, isHeld ? heldId : null, describedBy].filter(Boolean).join(" ") || undefined}
          onChange={(e) => onToggle(press(layer, on, e.target.checked).on)} />
        <label htmlFor={inputId}>{title.name}{title.more && <span className="title-more">{title.more}</span>}</label>
        <OriginBadge origin={layer.origin} />
        {stale && <span className="badge badge-stale">Stale</span>}
      </div>
      <LayerThumb id={layer.id} />
      <p className="layer-line">{summary}</p>
      {asks && <p className="layer-line" id={askId}>{asksLine}</p>}
      {isHeld && <p className="layer-line" id={heldId}>On while the console's look is “Thermal, measured”; choose None there to give it back.</p>}
      {on && layer.caveat && <p className="caveat">{layer.caveat}</p>}
      {on && isFailing && <p className="caveat" role="status">{drawn ? "This page could not load its map file, so the names and borders are missing." : "Tiles are failing to load from this provider: what you see may be incomplete."}</p>}
      <details className="deeper">
        <summary>What it is, and how sure</summary>
        {asks && <p>{asksSentence}</p>}
        <p>{layer.description}</p>
        <dl className="meta">
          <dt>Producer</dt><dd>{layer.producer}</dd>
          <dt>Licence</dt><dd>{licenceHref ? <a href={licenceHref} target="_blank" rel="noopener noreferrer">{layer.licence}</a> : layer.licence}</dd>
          <dt>Data date</dt><dd>{date}</dd>
          {layer.resolution_m && <><dt>Pixel</dt><dd>{resolutionText(layer.resolution_m)}</dd></>}
          {layer.made_by.length > 0 && <><dt>Made by</dt><dd><MadeBy norads={layer.made_by} names={names} onSatellite={onSatellite} /></dd></>}
          {where && <><dt>Shown</dt><dd>{where}{layer.min_view_km ? `, fading out below ${layer.min_view_km} km` : ""}</dd></>}
        </dl>
        {!on && layer.caveat && <p className="caveat">{layer.caveat}</p>}
        {!drawn && (
          <label className="opacity">
            Opacity
            <input type="range" min={0} max={1} step={0.05} value={alpha} style={groove(alpha, 0, 1)} onChange={(e) => onOpacity(Number(e.target.value))} />
          </label>
        )}
      </details>
    </li>
  );
}

/** A group's note. A long one is one line, its whole text one tap deeper. The whole text keeps the note's id: a
 *  description is read from hidden text too, so the one-at-a-time switches it describes still hear all of it. */
function GroupNote({ category, note, short }: { category: Category; note: string; short?: string }) {
  const id = `layers-${category}-note`;
  if (!short) return <p className="drawer-note" id={id}>{note}</p>;
  return (
    <details className="drawer-note note-more">
      <summary>{short}</summary>
      <p id={id}>{note}</p>
    </details>
  );
}

export function LayerList({ layers, enabled, opacity, failing, shown, loading, satelliteNames, held = null, onToggle, onOpacity, onSatellite, children, clockMs }: Props) {
  return (
    <div className="layer-groups">
      {GROUPS.map((g) => {
        // A stack is listed top first; overlays are one at a time, so they keep the registry's order of interest.
        const members = listed(layers).filter((l) => l.category === g.category);
        const inGroup = g.category === "overlay" ? members : members.reverse();
        if (!inGroup.length) return null;
        return (
          <section key={g.category} aria-labelledby={`layers-${g.category}`}>
            <h3 id={`layers-${g.category}`} className="drawer-h" tabIndex={-1}>{g.title}</h3>
            <GroupNote category={g.category} note={g.note} short={g.short} />
            <ul className="layer-list">
              {inGroup.map((layer) => (
                <LayerCard key={layer.id} layer={layer} on={enabled[layer.id] ?? false} alpha={opacity[layer.id] ?? layer.opacity}
                  isFailing={[layer, ...partsOf(layers, layer.id)].some((l) => failing[l.id] ?? false)} date={dateText(layer, shown[layer.id], loading[layer.id], clockMs)} names={satelliteNames}
                  describedBy={exclusiveGroup(layer) ? `layers-${g.category}-note` : undefined} isHeld={layer.id === held}
                  onToggle={(on) => onToggle(layer.id, on)} onOpacity={(v) => onOpacity(layer.id, v)} onSatellite={onSatellite} />
              ))}
            </ul>
          </section>
        );
      })}
      {children}
      <p className="drawer-note thumbs-note">
        The small pictures were made from this globe on {formatDate(madeOn)}; the street map's and the close-up detail's are drawings. The globe shows the newest data.
      </p>
    </div>
  );
}
