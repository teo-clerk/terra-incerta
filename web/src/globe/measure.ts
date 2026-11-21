// How wide a label is in its own font, for laying the globe's labels out so they never overlap. Measured on a 2D
// canvas with the font the label is drawn in, which must already be loaded (useFontsReady); estimated from the font
// size where there is no canvas.

interface MeasuringContext {
  font: string;
  measureText: (text: string) => { width: number };
}

export type Measure = (text: string, font: string) => number;

const DEFAULT_CACHE = 2_000;
/** An average Inter advance as a share of the font size, for the estimate. */
const ESTIMATE_EM = 0.6;
const FALLBACK_PX = 12;

function estimate(text: string, font: string): number {
  const size = /(\d+(?:\.\d+)?)px/.exec(font);
  return Array.from(text).length * (size ? Number(size[1]) : FALLBACK_PX) * ESTIMATE_EM;
}

/** A measurer over the context ``getContext`` returns, asked for lazily; widths are cached per text and font, the
 * oldest dropped past ``maxCached``. */
export function createMeasure(getContext: () => MeasuringContext | null, maxCached = DEFAULT_CACHE): Measure {
  const cache = new Map<string, number>();
  let context: MeasuringContext | null | undefined;
  return (text, font) => {
    const key = `${font}\u0000${text}`;
    const known = cache.get(key);
    if (known !== undefined) return known;
    if (context === undefined) context = getContext();
    let width: number;
    if (context) {
      context.font = font;
      width = context.measureText(text).width;
    } else {
      width = estimate(text, font);
    }
    cache.set(key, width);
    if (cache.size > maxCached) cache.delete(cache.keys().next().value as string);
    return width;
  };
}

/** The page's measurer, on one off-screen canvas. */
export const textWidth: Measure = createMeasure(() =>
  typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d"));
