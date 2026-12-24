import { useEffect, useMemo, useRef, useState } from "react";
import { isAnyObject, useJson } from "../../lib/data";
import { groove } from "../../ui/groove";
import { Readout } from "../Chart";

type SpeciesMaps = {
  records: number; truth: string; observers: string; uniform: string; target_group: string;
  spearman_with_truth: Record<"uniform" | "target_group", number>;
  spearman_with_observers: Record<"uniform" | "target_group", number>;
};
type Habitat = { height: number; width: number; cell_m: number; species: Record<string, SpeciesMaps> };

const isHabitat = (v: unknown): v is Habitat => isAnyObject(v) && typeof v.height === "number" && isAnyObject(v.species);

const NAMES: Record<string, string> = { wetland_heron: "Wetland heron", night_moth: "Night moth", meadow_orchid: "Meadow orchid" };

/** Viridis: perceptually uniform and readable under colour-vision deficiency. */
const VIRIDIS = ["#440154", "#482878", "#3e4989", "#31688e", "#26828e", "#1f9e89", "#35b779", "#6ece58", "#b5de2b", "#fde725"]
  .map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));

function colour(v: number): [number, number, number] {
  const x = Math.min(0.9999, Math.max(0, v)) * (VIRIDIS.length - 1);
  const i = Math.floor(x);
  const t = x - i;
  const [a, b] = [VIRIDIS[i], VIRIDIS[i + 1]];
  return [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * t) as [number, number, number];
}

function decode(b64: string): Uint8Array {
  return Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
}

function MapCanvas({ data, width, height, label, split }: { data: Uint8Array; width: number; height: number; label: string; split?: { other: Uint8Array; at: number } }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    const img = ctx.createImageData(width, height);
    const cut = split ? Math.round(split.at * width) : width;
    for (let i = 0; i < width * height; i++) {
      const src = split && i % width >= cut ? split.other : data;
      const v = src[i];
      const [r, g, b] = v === 255 ? [20, 30, 40] : colour(v / 254);
      img.data.set([r, g, b, 255], i * 4);
    }
    ctx.putImageData(img, 0, 0);
    if (split) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(cut - 0.5, 0, 1, height);
    }
  }, [data, width, height, split]);
  return <canvas ref={ref} className="map" width={width} height={height} role="img" aria-label={label} />;
}

export function AnimalsObservers() {
  const loaded = useJson("lab/habitat.json", isHabitat);
  const [species, setSpecies] = useState("wetland_heron");
  const [swipe, setSwipe] = useState(0.5);
  const maps = useMemo(() => {
    if (loaded.status !== "ready") return null;
    const s = loaded.data.species[species];
    return s ? { truth: decode(s.truth), observers: decode(s.observers), uniform: decode(s.uniform), target: decode(s.target_group), s } : null;
  }, [loaded, species]);

  if (loaded.status !== "ready" || !maps) {
    return <article className="toy"><h2>Animals or observers?</h2><p className="muted">{loaded.status === "error" ? `Data unavailable: ${loaded.message}` : "Loading…"}</p></article>;
  }
  const { width, height } = loaded.data;
  const s = maps.s;
  return (
    <article className="toy" aria-labelledby="animals-h">
      <h2 id="animals-h">Animals or observers? <span className="src">doc 02 §4 · rows 13–14</span></h2>
      <p className="muted">
        Records come from where people walk: near roads, near towns. Fit a habitat map against a uniform background
        and it learns where observers go. Against the records of everyone watching the same group (target-group
        background), the observers cancel out. This is a synthetic world, so the truth is known.
      </p>
      <div className="control">
        <label htmlFor="sp">Species</label>
        <select id="sp" value={species} onChange={(e) => setSpecies(e.target.value)}>
          {Object.keys(loaded.data.species).map((k) => <option key={k} value={k}>{NAMES[k] ?? k}</option>)}
        </select>
        <output>{s.records} records</output>
      </div>
      <div className="control">
        <label htmlFor="swipe">Uniform ◂ swipe ▸ target-group</label>
        <input id="swipe" type="range" min={0} max={1} step={0.01} value={swipe} style={groove(swipe, 0, 1)} onChange={(e) => setSwipe(Number(e.target.value))} />
        <output>{Math.round(swipe * 100)} %</output>
      </div>
      <MapCanvas data={maps.uniform} width={width} height={height} split={{ other: maps.target, at: swipe }}
        label="Habitat map: uniform background on the left of the divider, target-group background on the right" />
      <div className="map-row">
        <figure><MapCanvas data={maps.truth} width={width} height={height} label="Planted true habitat" /><figcaption>planted truth</figcaption></figure>
        <figure><MapCanvas data={maps.observers} width={width} height={height} label="Where observers recorded anything in this group" /><figcaption>where observers go</figcaption></figure>
        <figure><MapCanvas data={maps.target} width={width} height={height} label="Target-group habitat map" /><figcaption>target-group map</figcaption></figure>
      </div>
      <Readout items={[
        ["uniform ~ truth", s.spearman_with_truth.uniform.toFixed(2)],
        ["target-group ~ truth", s.spearman_with_truth.target_group.toFixed(2)],
        ["uniform ~ observers", s.spearman_with_observers.uniform.toFixed(2)],
        ["target-group ~ observers", s.spearman_with_observers.target_group.toFixed(2)],
      ]} />
      <p className="small faint">
        Rank correlations over {width}×{height} cells of {loaded.data.cell_m} m. Bright = more suitable (relative rank, not a
        probability of presence). The sensitive forest carnivore in this world is never mapped here, by policy.
        {species === "night_moth" && " The moth tracks night temperature, which no embedding sees: neither background can recover it, and the page should say so."}
      </p>
    </article>
  );
}
