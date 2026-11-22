// Ported from God's Eye View 0.3.0 (MIT, © 2026 Bilawal Sidhu): src/styles/thermal.js, surveillance.js, retro.js
// Changes: the hash and value-noise helpers the looks share, written once.
//
// Every look reads Cesium's post-process inputs (colorTexture, colorTextureDimensions, v_textureCoordinates) and two
// uniforms of the page's: time (seconds; frozen under reduced motion) and motion (0 under reduced motion, which also
// stops flicker, jitter and glitches). Pixel sizes are CSS pixels times czm_pixelRatio, so a look is the same size on
// every screen.

export const LOOK_HEADER = /* glsl */ `
uniform sampler2D colorTexture;
uniform vec2 colorTextureDimensions;
uniform float time;
uniform float motion;
in vec2 v_textureCoordinates;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

// A pixel cell of size css CSS pixels, snapped in texture coordinates.
vec2 snapToCell(vec2 uv, vec2 dims, float css) {
  float cell = max(1.0, css * czm_pixelRatio);
  return (floor(uv * dims / cell) + 0.5) * cell / dims;
}
`;
