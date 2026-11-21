// The derivations of docs 00-03, mirrored from src/eoatlas so The Lab computes what the tests assert.
// maths.test.ts checks every function against the same numbers as tests/test_doc_numbers.py.

export const MU_EARTH = 398600.4418; // km³ s⁻²
export const R_EARTH = 6378.137; // km
export const INT8_STEP = 2 / 255;

export const nullSd = (d: number): number => 1 / Math.sqrt(d);

/** Leading-term extreme-value law σ0√(2 ln N) (doc 01 §4); overstates the true maximum (erratum E2). */
export const leadingTermMax = (n: number, d: number): number => nullSd(d) * Math.sqrt(2 * Math.log(n));

/** ln Γ by Lanczos (g = 7, n = 9). */
function lnGamma(z: number): number {
  const g = 7;
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - lnGamma(1 - z);
  z -= 1;
  let x = c[0];
  for (let i = 1; i < g + 2; i++) x += c[i] / (z + i);
  const t = z + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}

/** Continued fraction for the incomplete beta (Numerical Recipes betacf, modified Lentz). */
function betacf(a: number, b: number, x: number): number {
  const tiny = 1e-300;
  let c = 1;
  let d = 1 - ((a + b) * x) / (a + 1);
  d = 1 / (Math.abs(d) < tiny ? tiny : d);
  let h = d;
  for (let m = 1; m <= 300; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((a + m2 - 1) * (a + m2));
    d = 1 / (Math.abs(1 + aa * d) < tiny ? tiny : 1 + aa * d);
    c = Math.abs(1 + aa / c) < tiny ? tiny : 1 + aa / c;
    h *= d * c;
    aa = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + m2 + 1));
    d = 1 / (Math.abs(1 + aa * d) < tiny ? tiny : 1 + aa * d);
    c = Math.abs(1 + aa / c) < tiny ? tiny : 1 + aa / c;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-14) break;
  }
  return h;
}

/** Upper tail 1 − I_x(a, b) of the regularised incomplete beta, accurate deep in the tail. */
export function betaUpperTail(x: number, a: number, b: number): number {
  if (x <= 0) return 1;
  if (x >= 1) return 0;
  const lnFront = lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x);
  if (x < (a + 1) / (a + b + 2)) return 1 - (Math.exp(lnFront) * betacf(a, b, x)) / a;
  return (Math.exp(lnFront) * betacf(b, a, 1 - x)) / b;
}

/** Exact q-quantile of the maximum null cosine over n cells in d dimensions: (1+cos)/2 ~ Beta((d-1)/2, (d-1)/2). */
export function nullMaxQuantile(n: number, d: number, q = 0.5): number {
  const a = (d - 1) / 2;
  const tail = -Math.expm1(Math.log(q) / n); // 1 − q^{1/n}, without cancellation
  let lo = 0.5;
  let hi = 1;
  for (let i = 0; i < 200; i++) {
    const mid = 0.5 * (lo + hi);
    if (betaUpperTail(mid, a, a) > tail) lo = mid;
    else hi = mid;
  }
  return 2 * (0.5 * (lo + hi)) - 1;
}

/** cos(m, a) for an object of area fraction f in a homogeneous background with a·b = c (doc 01 §6). */
export function mixedCellCosine(f: number, c = 0): number {
  return (f + (1 - f) * c) / Math.sqrt(f * f + (1 - f) ** 2 + 2 * f * (1 - f) * c);
}

/** p* = 1 − 1/κ (doc 00 §6). */
export const abstentionThreshold = (kappa: number): number => 1 - 1 / kappa;

export const fringeMm = (wavelengthCm = 5.55): number => (wavelengthCm * 10) / 2;
export const losFromVertical = (vertical: number, incidenceDeg: number): number =>
  vertical * Math.cos((incidenceDeg * Math.PI) / 180);

export const periodMinutes = (altitudeKm: number): number =>
  (2 * Math.PI * Math.sqrt((R_EARTH + altitudeKm) ** 3 / MU_EARTH)) / 60;

export const groundSpeedKmS = (altitudeKm: number): number =>
  Math.sqrt(MU_EARTH / (R_EARTH + altitudeKm)) * (R_EARTH / (R_EARTH + altitudeKm));

/** Horizontal SGP4 error at element age t, from the measured fits: the larger of linear and quadratic. */
export function predictedErrorKm(model: { e0_km: number; growth_km_per_day: number; quad_e0_km?: number;
  quad_c_km_per_day2?: number }, ageDays: number): number {
  const linear = model.e0_km + model.growth_km_per_day * ageDays;
  const quad = (model.quad_e0_km ?? 0) + (model.quad_c_km_per_day2 ?? 0) * ageDays * ageDays;
  return Math.max(linear, quad);
}
