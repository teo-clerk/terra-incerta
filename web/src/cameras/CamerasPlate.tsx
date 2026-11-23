// The road cameras' plate (fusion phase 8, stage 2): how many, whose, and what a mark opens.

import type { LoadedCameras } from "./file";

type Props = {
  cameras: LoadedCameras;
  onOpenLayers: () => void;
};

export function CamerasPlate({ cameras, onOpenLayers }: Props) {
  const n = cameras.cameras.length;
  return (
    <section className="plate key-plate" aria-label="Key for the road cameras">
      <button type="button" className="key-head link-button" onClick={onOpenLayers}>
        <span className="plate-label">Road cameras</span> <span className="plate-what">in Finland</span>
      </button>
      <span className="plate-when">{`${n.toLocaleString("en-GB")} of Fintraffic's road weather cameras.`}</span>
      <span className="key-classes">
        <span className="legend-row"><span className="ink camera-ink" aria-hidden="true" />A road camera: opening it asks Digitraffic for its newest picture</span>
      </span>
    </section>
  );
}
