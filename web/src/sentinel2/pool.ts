// Two to four render workers. Each file tile has one owner, the worker owning the fewest bytes when the tile is first
// asked for, which inflates it once and keeps it: every cut of that tile goes there, so no tile is inflated twice or
// held twice. Drawing goes to the worker with the fewest jobs waiting, with the pieces cut for it (transferred, not
// copied). A worker that crashes, or has jobs waiting and stays silent for STALL_MS, is replaced; its jobs fail as
// lost and are tried again once (runner.ts).

import type { CountDone, CountJob, CutDone, CutJob, CutRequest, DrawDone, DrawJob, JobFailed, WorkerReply } from "./job";
import type { Piece } from "./patch";
import { JobRunner, WorkerLost, type Cut } from "./runner";

export interface WorkerLike {
  postMessage(message: unknown, transfer?: Transferable[]): void;
  terminate(): void;
  onmessage: ((e: MessageEvent<WorkerReply>) => void) | null;
  onerror: ((e: ErrorEvent) => void) | null;
}

export const makeWorker = (): WorkerLike => new Worker(new URL("./worker.ts", import.meta.url), { type: "module", name: "sentinel-2" });

/** Leaves a core or two for the page and Cesium. */
export function defaultPoolSize(cores = typeof navigator === "undefined" ? 4 : navigator.hardwareConcurrency ?? 4): number {
  return Math.min(4, Math.max(2, cores - 2));
}

/** How long a worker with jobs waiting may stay silent before it is taken for stuck. No job takes more than a second
 * or two even on the slowed phone (the slowest, a burned-area count, about 1.5 s), and a worker answers each job as it
 * finishes, so twenty seconds of silence is a worker that will not answer. */
export const STALL_MS = 20_000;
/** Workers replaced in one session before the pool gives up: one that keeps stopping is not mended by another. */
export const REPLACE_MAX = 3;
/** File tiles whose owner is remembered; a session reads far fewer (a picture is capped at 1,000 requests). */
const OWNERS_MAX = 10_000;

type Done = Exclude<WorkerReply, JobFailed>;
type Pending = { worker: number; resolve: (d: Done) => void; reject: (e: Error) => void };
type Job = Omit<CutJob, "id"> | Omit<DrawJob, "id"> | Omit<CountJob, "id">;

const buffersOf = (pieces: readonly Piece[]): Transferable[] => pieces.map((p) => p.data.buffer as ArrayBuffer);
const piecesOf = (sets: readonly (Record<string, { pieces: Piece[] } | undefined> | undefined)[]): Piece[] =>
  sets.flatMap((s) => Object.values(s ?? {}).flatMap((r) => r?.pieces ?? []));
const inflatedBytes = (q: CutRequest) => q.tileWidth * q.tileHeight * q.samples * q.bytesPerSample;

export class RenderPool extends JobRunner {
  private readonly workers: WorkerLike[] = [];
  /** Jobs sent to each worker and not yet answered. */
  private readonly waiting: number[];
  /** Each worker's silence allowed, running while it has jobs waiting, and when it was started. */
  private readonly timers: (ReturnType<typeof setTimeout> | undefined)[];
  private readonly armedAt: number[];
  private readonly pending = new Map<number, Pending>();
  private readonly owners = new Map<string, number>();
  private readonly ownedBytes: number[];
  private next = 1;
  private turn = 0;
  private closed = false;
  private broken: Error | null = null;
  /** Workers put in place of one lost, this session. */
  replaced = 0;

  constructor(size: number, private readonly make: () => WorkerLike, private readonly cacheBytes: number) {
    super();
    this.waiting = Array(size).fill(0);
    this.timers = Array(size).fill(undefined);
    this.armedAt = Array(size).fill(0);
    this.ownedBytes = Array(size).fill(0);
    for (let i = 0; i < size; i++) this.workers.push(this.start(i));
  }

  /** A new worker at a place in the pool. Each tile is held once, so the workers' caches add up to the allowance. */
  private start(index: number): WorkerLike {
    const w = this.make();
    w.onmessage = (e) => { if (this.workers[index] === w) this.settle(e.data); };
    w.onerror = (e) => { if (this.workers[index] === w) this.lose(index, `a render worker stopped: ${e.message || "unknown error"}`); };
    w.postMessage({ type: "config", cacheBytes: Math.floor(this.cacheBytes / this.waiting.length) });
    return w;
  }

  /** The worker that owns a file tile: given at first sight to the worker owning the fewest bytes, then kept, so the
   * tile is inflated in one place and the workers' caches, an equal share each, fill evenly. */
  private ownerOf(q: CutRequest): number {
    const id = `${q.file}|${q.key}`;
    const known = this.owners.get(id);
    if (known !== undefined) return known;
    if (this.owners.size >= OWNERS_MAX) {
      this.owners.clear();
      this.ownedBytes.fill(0);
    }
    let best = 0;
    for (let i = 1; i < this.ownedBytes.length; i++) if (this.ownedBytes[i] < this.ownedBytes[best]) best = i;
    this.owners.set(id, best);
    this.ownedBytes[best] += inflatedBytes(q);
    return best;
  }

  protected async cut(requests: CutRequest[], urgent = false): Promise<Cut> {
    const byOwner = new Map<number, number[]>();
    requests.forEach((q, i) => {
      const o = this.ownerOf(q);
      byOwner.set(o, [...(byOwner.get(o) ?? []), i]);
    });
    // The compressed bytes are copied, not transferred: the broker keeps them for the next tile.
    const answers = await Promise.all([...byOwner].map(async ([owner, asked]) => ({
      asked, done: (await this.send({ kind: "cut", requests: asked.map((i) => requests[i]), ...(urgent ? { urgent } : {}) }, owner)) as CutDone,
    })));
    const pieces: Cut["pieces"] = Array(requests.length).fill(null);
    for (const { asked, done } of answers) asked.forEach((i, k) => { pieces[i] = done.pieces[k] ?? null; });
    return { pieces, inflated: answers.reduce((n, a) => n + a.done.inflated, 0), ms: Math.max(0, ...answers.map((a) => a.done.ms)) };
  }

  protected async draw(job: Omit<DrawJob, "kind" | "id">): Promise<DrawDone> {
    return (await this.send({ kind: "draw", ...job }, this.idlest(), buffersOf(piecesOf([job.rasters, job.prior])))) as DrawDone;
  }

  protected async count(job: Omit<CountJob, "kind" | "id">): Promise<CountDone> {
    return (await this.send({ kind: "count", ...job }, this.idlest(), buffersOf(piecesOf([job.after, job.before])))) as CountDone;
  }

  /** The worker with the fewest jobs waiting, taking turns among equals. */
  private idlest(): number {
    const n = this.workers.length;
    let best = this.turn % n;
    for (let k = 1; k < n; k++) {
      const i = (this.turn + k) % n;
      if (this.waiting[i] < this.waiting[best]) best = i;
    }
    this.turn += 1;
    return best;
  }

  private send(job: Job, worker: number, transfer: Transferable[] = []): Promise<Done> {
    if (this.broken) return Promise.reject(this.broken);
    if (this.closed) return Promise.reject(new Error("the render workers were closed"));
    const id = this.next++;
    return new Promise<Done>((resolve, reject) => {
      this.pending.set(id, { worker, resolve, reject });
      this.waiting[worker] += 1;
      // Started by the first job waiting, not again by each: a worker sent jobs but answering none is still stuck.
      if (this.timers[worker] === undefined) this.watch(worker);
      try {
        this.workers[worker].postMessage({ ...job, id }, transfer);
      } catch (e) {
        // Not sent (a buffer that cannot be cloned or moved): this job is not waiting on that worker.
        this.pending.delete(id);
        this.waiting[worker] -= 1;
        if (this.waiting[worker] === 0) this.watch(worker);
        reject(e instanceof Error ? e : new Error(String(e)));
      }
    });
  }

  /** Starts again the silence allowed a worker with jobs waiting, or stops it when none are. */
  private watch(worker: number): void {
    clearTimeout(this.timers[worker]);
    this.timers[worker] = undefined;
    if (this.waiting[worker] === 0) return;
    this.armedAt[worker] = Date.now();
    this.timers[worker] = setTimeout(() => this.stalled(worker), STALL_MS);
  }

  /** The silence ran out. If it ran out late, the page itself was stopped (a laptop asleep, a tab frozen) and the
   * worker's answers may be queued behind this very timer: it gets a fresh allowance, not the sack. */
  private stalled(worker: number): void {
    if (Date.now() - this.armedAt[worker] > STALL_MS * 1.5) this.watch(worker);
    else this.lose(worker, "a render worker stopped answering");
  }

  /** Takes a worker that crashed or stopped answering out of the pool: its jobs fail as lost, and a fresh worker
   * takes its place, owning the same file tiles with an empty cache. */
  private lose(index: number, why: string): void {
    this.workers[index].terminate();
    this.failAll(new WorkerLost(why), index);
    if (this.closed || this.broken) return;
    if (this.replaced >= REPLACE_MAX) return this.giveUp(`the render workers keep stopping (${why})`);
    this.replaced += 1;
    try {
      this.workers[index] = this.start(index);
    } catch (e) {
      this.giveUp(`a render worker could not be started again (${e instanceof Error ? e.message : String(e)})`);
    }
  }

  private giveUp(why: string): void {
    this.broken = new Error(why);
    this.failAll(this.broken);
    for (const w of this.workers) w.terminate();
  }

  close(): void {
    this.closed = true;
    this.failAll(new Error("the render workers were closed"));
    for (const w of this.workers) w.terminate();
  }

  private settle(msg: WorkerReply): void {
    const p = this.pending.get(msg.id);
    if (!p) return;
    this.pending.delete(msg.id);
    this.waiting[p.worker] -= 1;
    // An answer is progress: the worker gets its full allowance again for the jobs still waiting.
    this.watch(p.worker);
    if (msg.ok) p.resolve(msg);
    else p.reject(new Error(msg.message));
  }

  /** Rejects the jobs of one worker, or of all when none is named. */
  private failAll(error: Error, worker?: number): void {
    for (const [id, p] of [...this.pending]) {
      if (worker !== undefined && p.worker !== worker) continue;
      p.reject(error);
      this.pending.delete(id);
      this.waiting[p.worker] -= 1;
    }
    for (let i = 0; i < this.workers.length; i++) if (worker === undefined || i === worker) this.watch(i);
  }
}
