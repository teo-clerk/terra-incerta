// A row's small picture in the Layers drawer, under its switch. It is a second label for that switch, so pressing the
// picture works it; the picture itself says nothing to a screen reader, whose name for the switch stays the title.
// A row with no picture keeps its empty strip.

import { thumbOf } from "../layers/thumbs";

type Props = {
  /** The layer's id: its switch is `layer-<id>`. */
  id: string;
};

const SIZE = 38;

export function LayerThumb({ id }: Props) {
  const src = thumbOf(id);
  if (!src) return null;
  return (
    <label htmlFor={`layer-${id}`} className="layer-thumb" aria-hidden="true">
      <img src={src} alt="" width={SIZE} height={SIZE} loading="lazy" decoding="async" draggable={false} />
    </label>
  );
}
