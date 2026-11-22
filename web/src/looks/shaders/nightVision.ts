// Ported from God's Eye View 0.3.0 (MIT, © 2026 Bilawal Sidhu): src/styles/surveillance.js
// Changes: the HUD, its clock, REC dot and labels are gone (a styled picture shows no figures); the 121-tap bloom is
// 25 taps at a wider step; scan lines and cells are in CSS pixels; full strength at the original's defaults.

import { LOOK_HEADER } from "./common";

export const NIGHT_VISION = LOOK_HEADER + /* glsl */ `
vec2 barrelDistort(vec2 uv, float strength) {
  vec2 c = uv * 2.0 - 1.0;
  float r2 = dot(c, c);
  c *= 1.0 + r2 * strength * 0.5 + r2 * r2 * strength * 0.15;
  return c * 0.5 + 0.5;
}

float honeycomb(vec2 uv, vec2 dims) {
  vec2 p = uv * dims * (min(dims.x, dims.y) * 0.008);
  vec2 r = vec2(1.0, 1.732);
  vec2 h = r * 0.5;
  vec2 a = mod(p, r) - h;
  vec2 b = mod(p - h, r) - h;
  vec2 gv = dot(a, a) < dot(b, b) ? a : b;
  return smoothstep(0.4, 0.45, max(abs(gv.x), abs(gv.y * 0.577 + abs(gv.x) * 0.5)));
}

void main() {
  vec2 uv = v_textureCoordinates;
  vec2 dims = colorTextureDimensions;
  vec2 texel = czm_pixelRatio / dims;
  vec2 d = barrelDistort(uv, 0.5);
  // The tube's round field of view.
  vec2 centred = uv * 2.0 - 1.0;
  centred.x *= dims.x / dims.y;
  float radius = length(centred);
  float tube = pow(1.0 - smoothstep(0.6, 1.05, radius), 0.7);
  if (tube < 0.001 || d.x < 0.0 || d.x > 1.0 || d.y < 0.0 || d.y > 1.0) { out_FragColor = vec4(vec3(0.0), 1.0); return; }
  float shading = max(1.0 - radius * radius * 0.3, 0.0);
  d = snapToCell(d, dims, 2.5);
  // Gain 0.55 of the original: amplify, with a gentle curve.
  const float gain = 0.55;
  float level = mix(0.8, 2.5, gain);
  float amplified = pow(clamp(luma(texture(colorTexture, d).rgb) * level, 0.0, 1.0), mix(1.2, 0.7, gain));
  // Halos round bright lights (5 × 5 at 10 px; the original's 11 × 11 at 4 px reaches as far).
  float halo = 0.0;
  float total = 0.0;
  for (int y = -2; y <= 2; y++) {
    for (int x = -2; x <= 2; x++) {
      float w = exp(-float(x * x + y * y) / 2.88);
      halo += smoothstep(0.4, 0.9, luma(texture(colorTexture, d + vec2(float(x), float(y)) * texel * 10.0).rgb) * level) * w;
      total += w;
    }
  }
  vec3 phosphor = vec3(0.16, 1.0, 0.22);
  vec3 colour = phosphor * (amplified + (halo / total) * 0.45);
  // Tube grain: slow and coherent, plus sparkle in the dark (both still under reduced motion).
  colour += phosphor * (valueNoise(uv * 120.0 + vec2(time * 0.5, time * 0.3)) - 0.5) * mix(0.06, 0.2, gain);
  colour += phosphor * (1.0 - amplified) * hash(floor(uv * dims) + vec2(time * 200.0, time * 300.0) * motion) * 0.08 * gain;
  colour *= 1.0 - honeycomb(d, dims) * 0.04;
  // The display's scan lines, a CSS pixel apart; they roll only with motion allowed.
  float scan = pow(sin(d.y * dims.y / czm_pixelRatio * 1.2 + time * 2.0 * motion) * 0.5 + 0.5, 2.5);
  colour *= 1.0 - scan * 0.15;
  out_FragColor = vec4(clamp(colour * shading * tube, 0.0, 1.0), 1.0);
}
`;
