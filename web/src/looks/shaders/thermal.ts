// Ported from God's Eye View 0.3.0 (MIT, © 2026 Bilawal Sidhu): src/styles/thermal.js
// Changes: the HUD, its temperature readout, frame counter, scale bar and crosshair are gone (a styled picture shows
// no figures); the 81-tap bloom is 25 taps at twice the step; offsets and the sensor's cells are in CSS pixels; full
// strength, white-hot, monochrome (the original's defaults).

import { LOOK_HEADER } from "./common";

export const THERMAL = LOOK_HEADER + /* glsl */ `
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * valueNoise(p);
    p = p * 2.0 + vec2(100.0);
    a *= 0.5;
  }
  return v;
}

// Brightness to the look's 0–1 "warmth": sensitivity 0.75 of the original.
float warmth(vec3 c) {
  const float sens = 0.8125;
  return clamp((luma(c) - (0.5 - sens * 0.5)) / sens, 0.0, 1.0);
}

void main() {
  vec2 uv = v_textureCoordinates;
  vec2 dims = colorTextureDimensions;
  vec2 texel = czm_pixelRatio / dims;
  // The camera's round field of view.
  vec2 centred = uv * 2.0 - 1.0;
  centred.x *= dims.x / dims.y;
  float radius = length(centred);
  float lens = pow(1.0 - smoothstep(0.6, 1.05, radius), 0.7);
  if (lens < 0.001) { out_FragColor = vec4(vec3(0.0), 1.0); return; }
  float shading = max(1.0 - radius * radius * 0.25, 0.0);
  // A coarser sensor, then its soft optics (5 × 5).
  uv = snapToCell(uv, dims, 1.5);
  vec3 blurred = vec3(0.0);
  float total = 0.0;
  for (int y = -2; y <= 2; y++) {
    for (int x = -2; x <= 2; x++) {
      float w = exp(-0.25 * float(x * x + y * y));
      blurred += texture(colorTexture, uv + vec2(float(x), float(y)) * texel * 1.5).rgb * w;
      total += w;
    }
  }
  vec3 src = mix(texture(colorTexture, uv).rgb, blurred / total, 0.6);
  float t = warmth(src);
  // Contour bands.
  float band = smoothstep(0.04, 0.06, abs(fract(t * 12.0) - 0.5));
  t *= mix(1.0, band * 0.85 + 0.15, 0.3);
  vec3 colour = vec3(t);
  // Bloom on the hottest parts (5 × 5 at 6 px, the original's 9 × 9 at 3 px).
  float bloom = 0.0;
  float bloomTotal = 0.0;
  for (int y = -2; y <= 2; y++) {
    for (int x = -2; x <= 2; x++) {
      float w = exp(-0.25 * float(x * x + y * y));
      bloom += smoothstep(0.6, 1.0, warmth(texture(colorTexture, uv + vec2(float(x), float(y)) * texel * 6.0).rgb)) * w;
      bloomTotal += w;
    }
  }
  colour += (bloom / bloomTotal) * 0.52;
  // Slow sensor noise, drifting with time (still under reduced motion).
  colour += (fbm(uv * 80.0 + vec2(time * 0.3, time * 0.2)) - 0.5) * 0.08;
  out_FragColor = vec4(clamp(colour * shading * lens, 0.0, 1.0), 1.0);
}
`;
