// One face of the sky box drawn into a canvas: the Milky Way glow, dimmed, under the catalogue's stars as Gaussian dots
// whose light adds up.

import type { PlacedStar } from "./placeStars";

/** The glow's brightness: the stars carry the sky (God's Eye View's MILKY_WAY_INTENSITY). */
export const GLOW_LEVEL = 0.4;
/** Where a dot's profile is sampled, as fractions of its reach (three σ and a pixel). */
const STOPS = [0, 0.2, 0.4, 0.6, 0.8, 1];

export function drawFace(glow: CanvasImageSource | null, stars: readonly PlacedStar[], size: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser gave no 2D canvas to draw the sky in.");
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, size, size);
  if (glow) {
    // God's Eye View's faces are uploaded with their rows as they are; Cesium flips a canvas's rows on upload, so the
    // glow goes into the canvas upside down.
    ctx.save();
    ctx.globalAlpha = GLOW_LEVEL;
    ctx.translate(0, size);
    ctx.scale(1, -1);
    ctx.drawImage(glow, 0, 0, size, size);
    ctx.restore();
  }
  ctx.globalCompositeOperation = "lighter";
  for (const star of stars) drawDot(ctx, star);
  return canvas;
}

/** A round Gaussian of σ ``sigma``, squeezed to σ ``across`` at right angles to ``angle`` (placeStars.ts). */
function drawDot(ctx: CanvasRenderingContext2D, s: PlacedStar): void {
  const reach = 3 * s.sigma + 1;
  const [r, g, b] = s.rgb.map((c) => Math.round(c * 255));
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, reach);
  for (const t of STOPS) {
    const a = s.alpha * Math.exp(-0.5 * ((t * reach) / s.sigma) ** 2);
    gradient.addColorStop(t, `rgba(${r},${g},${b},${a.toFixed(4)})`);
  }
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(s.angle);
  ctx.scale(1, s.across / s.sigma);
  ctx.fillStyle = gradient;
  ctx.fillRect(-reach, -reach, 2 * reach, 2 * reach);
  ctx.restore();
}
