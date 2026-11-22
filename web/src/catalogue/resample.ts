// When each catalogue object gets a fresh SGP4 sample (motion.ts reckons between samples). An object is sampled again
// once its sample is more than RESAMPLE_MS of the clock's time away; a frame samples round the ring of objects until
// its budget is spent, and the next frame goes on from there, so every object is reached in turn. At the clock's
// fastest speed a frame is 60 s of clock time, and scrubbing moves every sample far at once: an object whose sample is
// more than MAX_RECKON_MS away is not drawn until it is sampled again.
//
// The two spans come from measuring reckoning against SGP4 over every object in the committed feeds (12,543, both
// sides of the sample; motion.test.ts holds them): the worst is a decaying rocket body at 16 revolutions a day,
// 43 m off after 30 s, 0.3 km after 120 s, 1.0 km after 180 s and 5.4 km after 300 s.

/** Clock time between samples while the budget keeps up: tens of metres at worst. */
export const RESAMPLE_MS = 30_000;
/** Clock time past which a reckoned point is not drawn: about a kilometre at worst. */
export const MAX_RECKON_MS = 180_000;

export class Resampler {
  /** Clock time of each object's last sample, ms; NaN before the first. */
  private readonly at: Float64Array;
  /** Whether that sample gave a state (SGP4 has none for a decayed or numerically lost orbit). */
  private readonly ok: Uint8Array;
  private cursor = 0;

  /** ``sample(i, atMs)`` makes object i's sample for that time and says whether SGP4 gave one. */
  constructor(private readonly n: number, private readonly sample: (i: number, atMs: number) => boolean) {
    this.at = new Float64Array(n).fill(Number.NaN);
    this.ok = new Uint8Array(n);
  }

  /** Samples the wanted objects that are due, round the ring from where the last frame stopped, until
   * ``overBudget()`` says the frame's share is spent. */
  run(atMs: number, wanted: (i: number) => boolean, overBudget: () => boolean): void {
    let k = this.cursor;
    for (let visited = 0; visited < this.n; visited++) {
      const i = k;
      k = (k + 1) % this.n;
      if (!wanted(i)) continue;
      const last = this.at[i];
      if (!Number.isNaN(last) && Math.abs(atMs - last) <= RESAMPLE_MS) continue;
      if (overBudget()) { k = i; break; }
      this.ok[i] = this.sample(i, atMs) ? 1 : 0;
      this.at[i] = atMs;
    }
    this.cursor = k;
  }

  /** Whether object i can be drawn at this time from its sample. */
  placeable(i: number, atMs: number): boolean {
    return this.ok[i] === 1 && Math.abs(atMs - this.at[i]) <= MAX_RECKON_MS;
  }

  /** Whether object i still waits for a sample it could be drawn from (a lost one does not wait). */
  behind(i: number, atMs: number): boolean {
    const last = this.at[i];
    return Number.isNaN(last) || Math.abs(atMs - last) > MAX_RECKON_MS;
  }
}
