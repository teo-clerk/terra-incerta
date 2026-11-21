// Seeded randomness so a toy shows the same draw to everyone who presses the same button.

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gaussian(rand: () => number): () => number {
  let spare: number | null = null;
  return () => {
    if (spare !== null) {
      const s = spare;
      spare = null;
      return s;
    }
    const u = Math.max(rand(), 1e-12);
    const v = rand();
    const r = Math.sqrt(-2 * Math.log(u));
    spare = r * Math.sin(2 * Math.PI * v);
    return r * Math.cos(2 * Math.PI * v);
  };
}

/** Cosines between one random unit query and ``n`` random unit vectors in ``d`` dimensions. */
export function nullCosines(n: number, d: number, seed: number): Float64Array {
  const g = gaussian(mulberry32(seed));
  const q = new Float64Array(d);
  let qn = 0;
  for (let j = 0; j < d; j++) { q[j] = g(); qn += q[j] * q[j]; }
  qn = Math.sqrt(qn);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let dot = 0;
    let norm = 0;
    for (let j = 0; j < d; j++) {
      const v = g();
      dot += v * q[j];
      norm += v * v;
    }
    out[i] = dot / (Math.sqrt(norm) * qn);
  }
  return out;
}
