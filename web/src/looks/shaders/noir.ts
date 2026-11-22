// Ported from God's Eye View 0.3.0 (MIT, © 2026 Bilawal Sidhu): src/styles/noir.js
// Changes: full strength always (no cross-fade uniform); its contrast, grain and vignette fixed at the original's
// defaults.

import { LOOK_HEADER } from "./common";

export const NOIR = LOOK_HEADER + /* glsl */ `
void main() {
  vec2 uv = v_textureCoordinates;
  vec4 color = texture(colorTexture, uv);
  vec3 gray = vec3(luma(color.rgb));
  // High contrast (1 + 1.2) around mid-grey.
  vec3 contrasted = clamp((gray - 0.5) * 2.2 + 0.5, 0.0, 1.0);
  // Film grain, fixed in place (it does not move, so it never flickers).
  float grain = fract(sin(dot(uv * colorTextureDimensions, vec2(12.9898, 78.233))) * 43758.5453);
  contrasted += (grain - 0.5) * 0.04;
  // Vignette and a little sepia warmth.
  vec2 v = uv * (1.0 - uv);
  float vig = pow(v.x * v.y * 16.0, 0.5);
  vec3 sepia = vec3(dot(contrasted, vec3(0.393, 0.769, 0.189)), dot(contrasted, vec3(0.349, 0.686, 0.168)),
    dot(contrasted, vec3(0.272, 0.534, 0.131)));
  out_FragColor = vec4(mix(contrasted, sepia, 0.15) * vig, color.a);
}
`;
