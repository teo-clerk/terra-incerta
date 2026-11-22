// The real star sky behind the globe: the catalogue and the Milky Way faces are fetched from this site the first time
// the sky is switched on, composed into six canvases for the clock's date, and handed to Cesium's public SkyBox. Once
// made it is kept, shown and hidden with the switch; its credit sits in the data attribution while it shows.

import { Credit, SkyBox, type CesiumWidget } from "@cesium/engine";
import { useEffect, useRef, useState } from "react";
import { dataUrl } from "../lib/data";
import { deviceHints } from "../sentinel2/budget";
import { FACES, type Face } from "./cubeFace";
import { drawFace } from "./drawSky";
import { placeStars, skyFaceSize, starScale } from "./placeStars";
import { decodeStars, isStarPack } from "./stars";

export type SkyState = "off" | "loading" | "ready" | "failed";

const FACE_FILE: Record<Face, string> = {
  positiveX: "px", negativeX: "nx", positiveY: "py", negativeY: "ny", positiveZ: "pz", negativeZ: "nz",
};

// Cesium renders a credit as HTML: this stays a constant, and nothing read from data is ever put into it.
export const SKY_CREDIT_HTML = 'Stars: Yale Bright Star Catalogue, 5th Revised Ed. (Hoffleit &amp; Warren 1991), CDS/VizieR V/50. '
  + 'Milky Way: <a href="https://www.eso.org/public/images/eso0932a/" target="_blank" rel="noopener noreferrer">ESO/S. Brunier</a> '
  + '(<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>; stars removed, blurred and reprojected).';

async function loadImage(url: string, signal: AbortSignal): Promise<HTMLImageElement> {
  const image = new Image();
  image.decoding = "async";
  image.src = url;
  await image.decode();
  if (signal.aborted) throw new DOMException("Aborted", "AbortError");
  return image;
}

const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Fetches the sky's files and draws its six faces; one face a task, so the page keeps answering. */
async function composeSky(viewer: CesiumWidget, atMs: number, signal: AbortSignal): Promise<Record<Face, HTMLCanvasElement>> {
  const [response, ...glows] = await Promise.all([
    fetch(dataUrl("sky/bright_stars.json"), { signal, credentials: "omit" }),
    ...FACES.map((f) => loadImage(dataUrl(`sky/milkyway_${FACE_FILE[f]}.webp`), signal)),
  ]);
  if (!response.ok) throw new Error(`The star catalogue answered ${response.status}.`);
  const pack: unknown = await response.json();
  if (!isStarPack(pack)) throw new Error("The star catalogue is not in the expected form.");
  // A phone-sized window as a hint of a small device (memory, GPU), not the layout: a portrait tablet gets the phone's
  // one-sheet layout (globe/flight.ts ONE_SHEET_QUERY) but keeps the larger sky.
  const size = skyFaceSize(deviceHints(), window.matchMedia("(max-width: 760px)").matches);
  const { canvas, camera } = viewer;
  const fov = "fov" in camera.frustum && typeof camera.frustum.fov === "number" ? camera.frustum.fov : Math.PI / 3;
  const placed = placeStars(decodeStars(pack), atMs, size, starScale(fov, canvas.clientWidth, canvas.clientHeight, size));
  const faces = {} as Record<Face, HTMLCanvasElement>;
  for (const [i, face] of FACES.entries()) {
    await nextTask();
    if (signal.aborted) throw new DOMException("Aborted", "AbortError");
    faces[face] = drawFace(glows[i], placed[face], size);
  }
  return faces;
}

export function useSky(viewer: CesiumWidget | null, on: boolean, atMs: number): SkyState {
  const [state, setState] = useState<SkyState>("off");
  const made = useRef<{ sky: SkyBox; credit: Credit } | null>(null);
  // One load per globe, carried on if the sky is switched off meanwhile (it is then made hidden).
  const loading = useRef<AbortController | null>(null);
  const onNow = useRef(on);
  const at = useRef(atMs);
  // Declared before the effect below, so it sees this render's values.
  useEffect(() => { onNow.current = on; at.current = atMs; });

  // Show or hide a sky already made; make it the first time it is asked for.
  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return;
    const ready = made.current;
    if (ready) {
      ready.sky.show = on;
      if (on) viewer.creditDisplay.addStaticCredit(ready.credit);
      else viewer.creditDisplay.removeStaticCredit(ready.credit);
      viewer.scene.requestRender();
      setState(on ? "ready" : "off");
      return;
    }
    if (!on || loading.current) return;
    const controller = new AbortController();
    loading.current = controller;
    setState("loading");
    composeSky(viewer, at.current, controller.signal).then((faces) => {
      if (viewer.isDestroyed()) return;
      const sky = new SkyBox({ sources: faces, show: onNow.current });
      const credit = new Credit(SKY_CREDIT_HTML, false);
      viewer.scene.skyBox = sky;
      made.current = { sky, credit };
      if (onNow.current) viewer.creditDisplay.addStaticCredit(credit);
      // Once Cesium has copied the faces into its cube map, the canvases' memory is let go.
      const release = viewer.scene.postRender.addEventListener(() => {
        if (!sky.show) return;
        release();
        for (const canvas of Object.values(faces)) { canvas.width = 1; canvas.height = 1; }
      });
      viewer.scene.requestRender();
      setState(onNow.current ? "ready" : "off");
    }).catch((error: unknown) => {
      if (error instanceof DOMException && error.name === "AbortError") return;
      // Said on the page, and reported, so a fault in the drawing is not mistaken for a network failure.
      window.reportError(error);
      setState("failed");
    }).finally(() => { if (loading.current === controller) loading.current = null; });
  }, [viewer, on]);

  // The sky goes with the globe.
  useEffect(() => () => {
    loading.current?.abort();
    loading.current = null;
    const ready = made.current;
    made.current = null;
    if (!ready || !viewer || viewer.isDestroyed()) return;
    viewer.creditDisplay.removeStaticCredit(ready.credit);
    viewer.scene.skyBox = undefined;
    ready.sky.destroy();
  }, [viewer]);

  return state;
}
