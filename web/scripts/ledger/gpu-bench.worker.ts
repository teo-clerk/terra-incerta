// The Phase 5 gate's other half: would a WebGL2 renderer in the worker (OffscreenCanvas) draw a tile in half the
// time the CPU does? Both draw the same patches (true colour, and infrared, the costliest single view): the CPU with
// the page's own renderPlanes, the GPU with a prototype shader doing the same sampling. Each is timed from the
// patches to the finished RGBA (the GPU's upload, draw and read back included, and both pad the edges), and the two
// pictures are compared pixel by pixel. A measurement, not shipped code.

import { stretchLut } from "../../src/sentinel2/bands";
import type { Patch } from "../../src/sentinel2/patch";
import { padEdges, renderPlanes, type Plane } from "../../src/sentinel2/render";

const TILE = 256;
const CONTROL = 9;

/** A patch of smooth made-up ground, ``samples`` per pixel, with a no-data corner; and a control grid that maps the
 * tile onto it rotated and scaled as a UTM file meets a geographic tile. */
function plane(samples: number, seed: number, scale: number, nodata = 0): Plane {
  const cols = Math.ceil(TILE * scale * 1.1) + 4, rows = cols;
  const data = new Uint16Array(cols * rows * samples);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      for (let s = 0; s < samples; s++) {
        const v = 1 + Math.abs(Math.sin((c + seed) * 0.05 + s) * Math.cos((r - seed) * 0.07) * 6000 + ((c * 7 + r * 13 + s * 5 + seed) % 97) * 20);
        data[(r * cols + c) * samples + s] = c + r < 40 ? nodata : Math.min(65535, Math.round(v));
      }
    }
  }
  const patch: Patch = { col0: 0, row0: 0, cols, rows, samples, data };
  const grid = new Float64Array(CONTROL * CONTROL * 2);
  const angle = 0.035, cos = Math.cos(angle) * scale, sin = Math.sin(angle) * scale;
  for (let j = 0; j < CONTROL; j++) {
    for (let i = 0; i < CONTROL; i++) {
      const x = (i * TILE) / (CONTROL - 1), y = (j * TILE) / (CONTROL - 1);
      grid[(j * CONTROL + i) * 2] = 2 + x * cos - y * sin + 10 - 0.5;
      grid[(j * CONTROL + i) * 2 + 1] = 2 + x * sin + y * cos - 0.5;
    }
  }
  return { patch, nodata, scale: samples === 3 ? 1 : 0.0001, offset: samples === 3 ? 0 : -0.1, grid };
}

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp usampler2D; precision highp sampler2D;
uniform sampler2D grids; out vec4 colour;
vec2 sourceAt(int g) {
  vec2 f = gl_FragCoord.xy / ${TILE / (CONTROL - 1)}.0;
  ivec2 ij = min(ivec2(floor(f)), ivec2(${CONTROL - 2}));
  vec2 uv = f - vec2(ij);
  int y = g * ${CONTROL} + ij.y;
  vec2 a = texelFetch(grids, ivec2(ij.x, y), 0).rg, b = texelFetch(grids, ivec2(ij.x + 1, y), 0).rg;
  vec2 c = texelFetch(grids, ivec2(ij.x, y + 1), 0).rg, d = texelFetch(grids, ivec2(ij.x + 1, y + 1), 0).rg;
  return mix(mix(a, b, uv.x), mix(c, d, uv.x), uv.y);
}
`;

const TRUE_FS = `${HEAD}
uniform usampler2D img; uniform uint nodata;
bool at(ivec2 p, out vec3 v) {
  ivec2 n = textureSize(img, 0);
  if (p.x < 0 || p.y < 0 || p.x >= n.x || p.y >= n.y) { v = vec3(0); return false; }
  uvec3 s = texelFetch(img, p, 0).rgb;
  v = vec3(s);
  return s.r != nodata && s.g != nodata && s.b != nodata;
}
void main() {
  vec2 s = sourceAt(0), fl = floor(s), uv = s - fl;
  ivec2 p = ivec2(fl);
  vec3 a, b, c, d;
  bool va = at(p, a), vb = at(p + ivec2(1, 0), b), vc = at(p + ivec2(0, 1), c), vd = at(p + ivec2(1, 1), d);
  bool near = uv.x < 0.5 ? (uv.y < 0.5 ? va : vc) : (uv.y < 0.5 ? vb : vd);
  if (!near) { colour = vec4(0); return; }
  float wa = va ? (1.0 - uv.x) * (1.0 - uv.y) : 0.0, wb = vb ? uv.x * (1.0 - uv.y) : 0.0;
  float wc = vc ? (1.0 - uv.x) * uv.y : 0.0, wd = vd ? uv.x * uv.y : 0.0;
  colour = vec4((a * wa + b * wb + c * wc + d * wd) / (wa + wb + wc + wd) / 255.0, 1.0);
}`;

const INFRARED_FS = `${HEAD}
uniform usampler2D band[3]; uniform uint nodata; uniform sampler2D luts;
float bilinear(usampler2D t, vec2 s, out bool ok) {
  ivec2 n = textureSize(t, 0);
  vec2 fl = floor(s), uv = s - fl; ivec2 p = ivec2(fl);
  float v[4]; bool has[4];
  for (int q = 0; q < 4; q++) {
    ivec2 c = p + ivec2(q & 1, q >> 1);
    bool inside = c.x >= 0 && c.y >= 0 && c.x < n.x && c.y < n.y;
    uint x = inside ? texelFetch(t, c, 0).r : nodata;
    has[q] = x != nodata; v[q] = float(x);
  }
  bool near = uv.x < 0.5 ? (uv.y < 0.5 ? has[0] : has[2]) : (uv.y < 0.5 ? has[1] : has[3]);
  ok = near;
  if (!near) return 0.0;
  float w0 = has[0] ? (1.0 - uv.x) * (1.0 - uv.y) : 0.0, w1 = has[1] ? uv.x * (1.0 - uv.y) : 0.0;
  float w2 = has[2] ? (1.0 - uv.x) * uv.y : 0.0, w3 = has[3] ? uv.x * uv.y : 0.0;
  return (v[0] * w0 + v[1] * w1 + v[2] * w2 + v[3] * w3) / (w0 + w1 + w2 + w3);
}
float stretched(int q, float dn) {
  int i = int(min(65535.0, floor(dn + 0.5)));
  return texelFetch(luts, ivec2(i & 255, q * 256 + (i >> 8)), 0).r;
}
void main() {
  bool ok0, ok1, ok2;
  float s0 = bilinear(band[0], sourceAt(0), ok0);
  float s1 = bilinear(band[1], sourceAt(1), ok1);
  float s2 = bilinear(band[2], sourceAt(2), ok2);
  if (!(ok0 && ok1 && ok2)) { colour = vec4(0); return; }
  colour = vec4(stretched(0, s0), stretched(1, s1), stretched(2, s2), 1.0);
}`;

const VS = `#version 300 es
in vec2 corner; void main() { gl_Position = vec4(corner, 0.0, 1.0); }`;

class Gpu {
  readonly gl: WebGL2RenderingContext;
  private readonly programs = new Map<string, WebGLProgram>();
  private readonly out = new Uint8Array(TILE * TILE * 4);

  constructor() {
    const gl = new OffscreenCanvas(TILE, TILE).getContext("webgl2", { antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error("no WebGL2 in this worker");
    this.gl = gl;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.viewport(0, 0, TILE, TILE);
  }

  program(name: string, fs: string): WebGLProgram {
    const hit = this.programs.get(name);
    if (hit) return hit;
    const { gl } = this;
    const p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
      gl.attachShader(p, s);
    }
    gl.bindAttribLocation(p, 0, "corner");
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "link");
    this.programs.set(name, p);
    return p;
  }

  texture(unit: number, upload: () => void): WebGLTexture {
    const { gl } = this;
    const t = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    upload();
    return t;
  }

  grids(unit: number, planes: readonly Plane[]): WebGLTexture {
    const { gl } = this;
    const all = new Float32Array(planes.length * CONTROL * CONTROL * 2);
    planes.forEach((p, g) => { for (let k = 0; k < CONTROL * CONTROL; k++) { all[(g * 81 + k) * 2] = p.grid[k * 2] - p.patch.col0; all[(g * 81 + k) * 2 + 1] = p.grid[k * 2 + 1] - p.patch.row0; } });
    return this.texture(unit, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, CONTROL, CONTROL * planes.length, 0, gl.RG, gl.FLOAT, all));
  }

  /** Draws, reads back, and pads the edges as the CPU path does. */
  finish(textures: WebGLTexture[]): Uint8ClampedArray {
    const { gl } = this;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.readPixels(0, 0, TILE, TILE, gl.RGBA, gl.UNSIGNED_BYTE, this.out);
    for (const t of textures) gl.deleteTexture(t);
    return padEdges(new Uint8ClampedArray(this.out), TILE);
  }

  trueColour(visual: Plane): Uint8ClampedArray {
    const { gl } = this;
    const p = this.program("true", TRUE_FS);
    gl.useProgram(p);
    const img = this.texture(0, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB16UI, visual.patch.cols, visual.patch.rows, 0, gl.RGB_INTEGER, gl.UNSIGNED_SHORT, visual.patch.data));
    const grids = this.grids(1, [visual]);
    gl.uniform1i(gl.getUniformLocation(p, "img"), 0);
    gl.uniform1i(gl.getUniformLocation(p, "grids"), 1);
    gl.uniform1ui(gl.getUniformLocation(p, "nodata"), visual.nodata);
    return this.finish([img, grids]);
  }

  infrared(bands: Plane[], luts: WebGLTexture): Uint8ClampedArray {
    const { gl } = this;
    const p = this.program("infrared", INFRARED_FS);
    gl.useProgram(p);
    const tex = bands.map((b, i) => this.texture(i, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16UI, b.patch.cols, b.patch.rows, 0, gl.RED_INTEGER, gl.UNSIGNED_SHORT, b.patch.data)));
    const grids = this.grids(3, bands);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, luts);
    gl.uniform1iv(gl.getUniformLocation(p, "band"), [0, 1, 2]);
    gl.uniform1i(gl.getUniformLocation(p, "grids"), 3);
    gl.uniform1i(gl.getUniformLocation(p, "luts"), 4);
    gl.uniform1ui(gl.getUniformLocation(p, "nodata"), bands[0].nodata);
    return this.finish([...tex, grids]);
  }

  /** The three bands' stretch tables, made once per session as the CPU makes its own. */
  luts(bands: Plane[]): WebGLTexture {
    const { gl } = this;
    const all = new Float32Array(3 * 65536);
    bands.forEach((b, q) => { const lut = stretchLut(b.scale, b.offset); for (let i = 0; i < 65536; i++) all[q * 65536 + i] = lut[i] / 255; });
    return this.texture(4, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, 256, 3 * 256, 0, gl.RED, gl.FLOAT, all));
  }
}

const quantile = (xs: number[], q: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(q * xs.length))];

function compare(a: Uint8ClampedArray, b: Uint8ClampedArray): { maxDiff: number; over1: number } {
  let maxDiff = 0, over1 = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i]);
    maxDiff = Math.max(maxDiff, d);
    if (d > 1) over1 += 1;
  }
  return { maxDiff, over1 };
}

self.onmessage = (e: MessageEvent<{ tiles: number }>) => {
  const gpu = new Gpu();
  const result: Record<string, unknown> = { renderer: gpu.gl.getParameter(gpu.gl.RENDERER) };
  for (const mode of ["true", "infrared"] as const) {
    const cpu: number[] = [], gl: number[] = [];
    let maxDiff = 0, over1 = 0, pixels = 0;
    const lutBands = [plane(1, 0, 1.2), plane(1, 1, 1.2), plane(1, 2, 1.2)];
    const luts = gpu.luts(lutBands);
    for (let t = 0; t < e.data.tiles + 5; t++) {
      const scale = 1 + (t % 5) * 0.1;
      const planes = mode === "true" ? { visual: plane(3, t, scale) } : { swir22: plane(1, t, scale), nir08: plane(1, t + 1, scale), red: plane(1, t + 2, scale) };
      const t0 = performance.now();
      const a = renderPlanes(mode, planes, TILE);
      const t1 = performance.now();
      const b = mode === "true" ? gpu.trueColour(planes.visual!) : gpu.infrared([planes.swir22!, planes.nir08!, planes.red!], luts);
      const t2 = performance.now();
      if (t < 5) continue; // warm-up: shaders compile, the JIT settles
      cpu.push(t1 - t0); gl.push(t2 - t1);
      const c = compare(a, b);
      maxDiff = Math.max(maxDiff, c.maxDiff); over1 += c.over1; pixels += a.length / 4;
    }
    const r = (xs: number[]) => ({ p50: Number(quantile(xs, 0.5).toFixed(2)), p95: Number(quantile(xs, 0.95).toFixed(2)) });
    result[mode] = { tiles: cpu.length, cpuMs: r(cpu), gpuMs: r(gl), maxChannelDiff: maxDiff, channelsOver1: over1, pixels };
  }
  self.postMessage(result);
};
