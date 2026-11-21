// The globe's inks: the colours and fonts drawn into the 3D scene (satellite and event marks, their labels, the place
// sign, place names, borders, and the strips the satellites image). CSS cannot reach the canvas, so these are the
// scene's own tokens: the same colours as the stylesheet's (styles/tokens.css), and changed with them.

export const INK = {
  /** Optical satellites, the strips they image and the place sign: --ink-optical. */
  optical: "#ffc72c",
  /** Satellites that image, radar strips, place names and borders: --label. */
  label: "#f3f0e7",
  /** Seas and coastlines: --label-2. */
  label2: "#b9b5aa",
  /** Satellites that are not imaging (retired, being tested): a grey between --label-3 and --separator. */
  idle: "#7d8086",
  /** Outlines and label backgrounds: --surface. */
  halo: "#0d0e10",
} as const;

/** Each kind of live event's own colour: data inks, each paired with its own glyph shape. */
export const EVENT_INK = {
  storm: "#6fd3ff",
  volcano: "#ff5a36",
  fire: "#ff9a2e",
  ice: "#d4f1ff",
  quake: "#f07ad8",
} as const;

export const FONT = {
  /** Satellite and event labels. */
  label: "600 12px 'Martian Mono Variable', ui-monospace, monospace",
  /** The place sign. */
  sign: "700 15px 'Atkinson Hyperlegible Next Variable', system-ui, sans-serif",
  /** Place names, by kind. */
  sea: "500 11px 'Martian Mono Variable', ui-monospace, monospace",
  country: "800 12px 'Atkinson Hyperlegible Next Variable', system-ui, sans-serif",
  city: "600 12px 'Atkinson Hyperlegible Next Variable', system-ui, sans-serif",
} as const;

/** "255, 199, 44": a six-digit hex ink as the channels a canvas ``rgb()`` or ``rgba()`` string takes. */
export function channels(hex: string): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) throw new Error(`not a six-digit hex colour: ${hex}`);
  return [m[1], m[2], m[3]].map((h) => Number.parseInt(h, 16)).join(", ");
}
