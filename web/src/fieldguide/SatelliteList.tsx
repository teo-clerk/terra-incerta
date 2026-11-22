// The Satellites drawer: every satellite in the fleet as a row, with what kind of instrument it carries and what it
// is doing now. The keyboard path to every marker on the globe.

import type { ReactNode } from "react";
import type { SatelliteRecord } from "../lib/types";
import { INK } from "../globe/ink";
import { glyphColour } from "../satellites/entities";
import { PaintKey } from "../satellites/PaintKey";
import type { Tracked } from "../satellites/orbit";
import { missionFor } from "./missions";
import { SATELLITE_WORD_TEXT, satelliteStatus } from "./status";

type Props = {
  tracked: Tracked[]; missing: SatelliteRecord[]; at: Date; selected: number | null; onSelect: (norad: number) => void;
  /** Below the curated fleet: the catalogue's switches. */
  children?: ReactNode;
};

function Row({ t, record, at, selected, onSelect }: { t: Tracked | null; record: SatelliteRecord; at: Date; selected: boolean; onSelect: (n: number) => void }) {
  const status = satelliteStatus(t, record, at);
  const mission = missionFor(record);
  const colour = t ? glyphColour(t) : INK.idle;
  return (
    <li>
      <button type="button" className={selected ? "sat-row selected" : "sat-row"} aria-current={selected || undefined} onClick={() => onSelect(record.norad)}>
        <span className="sat-glyph" style={{ background: colour }} aria-hidden="true" />
        <span className="sat-name">{record.name.replace(" Michael Freilich", "")}</span>
        <span className="sat-kind">{mission?.kindWord ?? record.swath.instrument}</span>
        <span className={`sat-status tone-${status.tone}`}>{SATELLITE_WORD_TEXT[status.word]}</span>
      </button>
    </li>
  );
}

const GROUPS: { group: SatelliteRecord["group"]; title: string; note: string }[] = [
  {
    group: "copernicus",
    title: "Copernicus Sentinels",
    note: "Europe's Earth-observation fleet. White markers are imaging, grey ones are not. Each paints the strip it images: white for a camera, which needs daylight; violet for a radar, which works day and night.",
  },
  {
    group: "partner",
    title: "The satellites behind the daily layers",
    note: "NASA, NOAA and USGS satellites whose pictures fill the layers. Drawn with their tracks; only the Sentinels paint what they imaged, so the globe stays readable.",
  },
];

export function SatelliteList({ tracked, missing, at, selected, onSelect, children }: Props) {
  const rows = [...tracked.map((t) => ({ t, record: t.record })), ...missing.map((record) => ({ t: null, record }))];
  return (
    <>
      <PaintKey className="drawer-key" />
      {GROUPS.map(({ group, title, note }) => (
        <section key={group} aria-labelledby={`sat-list-${group}`}>
          <h3 id={`sat-list-${group}`} className="drawer-h">{title}</h3>
          <p className="drawer-note">{note}</p>
          <ul className="sat-list">
            {rows.filter((r) => r.record.group === group).map(({ t, record }) => (
              <Row key={record.norad} t={t} record={record} at={at} selected={selected === record.norad} onSelect={onSelect} />
            ))}
          </ul>
        </section>
      ))}
      {children}
    </>
  );
}
