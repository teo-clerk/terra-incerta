// Ported from God's Eye View 0.3.0 (MIT, © 2026 Bilawal Sidhu): src/styles/retro.js
// Changes: the Bayer matrix is a constant (not built on every pixel); cells, scan lines and the shadow mask are in CSS
// pixels; jitter, flicker, glitch bars and the rolling scan stop under reduced motion; full strength at the
// original's defaults (pixelation 5, no barrel bulge, instability 0.4).

import { LOOK_HEADER } from "./common";

export const CRT = LOOK_HEADER + /* glsl */ `
const int BAYER[64] = int[64](
   0, 32,  8, 40,  2, 34, 10, 42,
  48, 16, 56, 24, 50, 18, 58, 26,
  12, 44,  4, 36, 14, 46,  6, 38,
  60, 28, 52, 20, 62, 30, 54, 22,
   3, 35, 11, 43,  1, 33,  9, 41,
  51, 19, 59, 27, 49, 17, 57, 25,
  15, 47,  7, 39, 13, 45,  5, 37,
  63, 31, 55, 23, 61, 29, 53, 21);

float bayer8(vec2 pos) {
  ivec2 p = ivec2(mod(pos, 8.0));
  return float(BAYER[p.x + p.y * 8]) / 64.0;
}

void main() {
  vec2 uv = v_textureCoordinates;
  vec2 dims = colorTextureDimensions;
  vec2 css = dims / czm_pixelRatio;
  float instability = 0.4 * motion;
  // A few scan lines jump sideways for a moment.
  float line = floor(uv.y * css.y);
  float jump = step(0.97 - instability * 0.04, hash(vec2(line, floor(time * 8.0))));
  vec2 j = uv + vec2((hash(vec2(line * 7.0, floor(time * 12.0))) - 0.5) * 0.008 * instability * jump, 0.0);
  // Colour fringes towards the edges.
  vec2 c = j - 0.5;
  float fringe = length(c) * 0.008;
  vec3 colour = vec3(texture(colorTexture, j + c * fringe).r, texture(colorTexture, j).g, texture(colorTexture, j - c * fringe).b);
  // Big pixels (5 CSS px), dithered and posterised to 10 levels.
  const float cell = 5.0;
  colour = mix(colour, texture(colorTexture, snapToCell(j, dims, cell)).rgb, 0.7);
  vec3 dithered = colour + (bayer8(j * css / cell) - 0.5) * 0.12;
  vec3 poster = floor(dithered * 10.0 + 0.5) / 10.0;
  vec3 result = mix(vec3(luma(poster)), poster, 1.3);
  // The shadow mask's stripes, one CSS pixel each.
  float sub = mod(uv.x * css.x, 3.0);
  vec3 mask = vec3(smoothstep(0.0, 0.8, 1.0 - abs(sub - 0.5)), smoothstep(0.0, 0.8, 1.0 - abs(sub - 1.5)),
    smoothstep(0.0, 0.8, 1.0 - abs(sub - 2.5)));
  result = mix(result, result * (mask * 0.7 + 0.3), 0.3 * smoothstep(2.0, 6.0, cell));
  vec2 inCell = fract(uv * css / cell);
  result *= smoothstep(0.0, 0.08, min(min(inCell.x, 1.0 - inCell.x), min(inCell.y, 1.0 - inCell.y))) * 0.15 + 0.85;
  // Scan lines (rolling only with motion allowed), a faint ghost, flicker and a rare bright bar.
  float scan = pow(sin(uv.y * css.y + time * 2.5 * motion) * 0.5 + 0.5, 1.5);
  result *= scan * 0.35 + 0.65;
  result += vec3(luma(texture(colorTexture, j - vec2(2.0 / css.x, 0.0)).rgb)) * 0.08 * 0.4;
  result *= 1.0 - (sin(time * 188.5) * 0.5 + 0.5) * 0.03 * instability;
  if (step(0.92 - instability * 0.08, hash(vec2(floor(time * 2.0), 0.0))) > 0.0 && instability > 0.0) {
    result += (1.0 - smoothstep(0.0, 0.003, abs(uv.y - hash(vec2(floor(time * 2.0), 1.0))))) * 0.3 * instability;
  }
  // Warm phosphor and the tube's darker corners.
  result = mix(result, result * vec3(1.02, 1.0, 0.94), 0.4);
  vec2 v = uv * (1.0 - uv);
  result *= mix(1.0, clamp(pow(v.x * v.y * 20.0, 0.4), 0.0, 1.0), 0.6);
  out_FragColor = vec4(clamp(result, 0.0, 1.0), 1.0);
}
`;
