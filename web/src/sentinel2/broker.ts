// Every byte of Sentinel-2 the page reads goes through here, on the main thread: the page's security policy then
// covers each request, the end-to-end tests can intercept them, and one counter is the true total. Workers never
// fetch. Reads are byte ranges of files under one bucket path; an answer that is not exactly the range asked for
// (a 200 with the whole 181 MB file, a short body) is refused, not trusted.

import { isDroppedConnection, readAtMost } from "../lib/http";
import { ByteLru } from "./lru";
import { mergeRanges, type Block } from "./ranges";
import { NeedMoreBytes, parseCog, type CogHeader, type CogLevel } from "./tiff";

const HEADER_BYTES = 16_384;
const HEADER_MAX = 65_536;
const MAX_IN_FLIGHT = 6;
const RETRIES = 2;
const COMPRESSED_CACHE_BYTES = 64 * 1024 * 1024;

export class BudgetExceeded extends Error {
  constructor(readonly budget: number) {
    super(`the ${Math.round(budget / 1e6)} MB allowed for this picture is used up`);
  }
}

/** Requests one picture may make: far above what a place takes (under 100 in the live runs), far below a flood. */
export const MAX_REQUESTS = 1000;

export interface BrokerOptions {
  budget: number;
  /** MAX_REQUESTS unless a test says otherwise. */
  maxRequests?: number;
  allowedPrefix: string;
  fetchImpl?: typeof fetch;
  retryDelayMs?: (attempt: number) => number;
}

export interface BrokerStats {
  bytes: number;
  requests: number;
}

/** Deflate never makes data much bigger than it was: twice a raw tile and a little is beyond any honest tile. */
const maxCompressed = (l: CogLevel) => 2 * l.tileWidth * l.tileHeight * l.samples * l.bytesPerSample + 1024;

const jitter = (attempt: number) => 300 * 2 ** attempt * (0.5 + Math.random());
/** A pause that ends early, rejecting, when the picture is closed. */
const wait = (ms: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
  const done = () => { clearTimeout(timer); reject(signal.reason); };
  const timer = setTimeout(() => { signal.removeEventListener("abort", done); resolve(); }, ms);
  signal.addEventListener("abort", done, { once: true });
});

export class Broker {
  private readonly headers = new Map<string, Promise<CogHeader>>();
  private readonly compressed = new ByteLru<Uint8Array>(COMPRESSED_CACHE_BYTES, (v) => v.byteLength);
  private readonly pending = new Map<string, Promise<Uint8Array>>();
  private readonly controller = new AbortController();
  private readonly waiting: (() => void)[] = [];
  private inFlight = 0;
  private bytes = 0;
  /** Bytes asked for and not yet arrived, held against the budget so parallel reads cannot overshoot it. */
  private reserved = 0;
  private requests = 0;
  /** Requests started, counted before each is sent, so parallel reads cannot overshoot the limit either. */
  private started = 0;
  private readonly listeners = new Set<(s: BrokerStats) => void>();

  constructor(private readonly opts: BrokerOptions) {}

  stats(): BrokerStats { return { bytes: this.bytes, requests: this.requests }; }

  onProgress(listener: (s: BrokerStats) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Cancels every read in flight and refuses new ones. */
  abort(): void { this.controller.abort(new DOMException("the picture was closed", "AbortError")); }

  get signal(): AbortSignal { return this.controller.signal; }

  /** A file's parsed header. ``size``, the catalogue's file size, keeps the first read inside a small file. */
  header(href: string, size: number | null = null): Promise<CogHeader> {
    const hit = this.headers.get(href);
    if (hit) return hit;
    const made = this.readHeader(href, size);
    made.catch(() => this.headers.delete(href));
    this.headers.set(href, made);
    return made;
  }

  /** A tile's compressed bytes if they have already been read; never asks for them. */
  peek(href: string, levelIndex: number, tx: number, ty: number): Uint8Array | null {
    return this.compressed.get(`${href}|${levelIndex}|${tx},${ty}`) ?? null;
  }

  /** The compressed bytes of each tile asked for, keyed "tx,ty". A tile already on its way for another Cesium tile is
   * waited for, not asked for again: a 1024 px file tile feeds up to sixteen 256 px Cesium tiles. */
  async blocks(href: string, levelIndex: number, level: CogLevel, tiles: readonly { tx: number; ty: number }[]): Promise<Map<string, Uint8Array>> {
    const cols = Math.ceil(level.width / level.tileWidth);
    const out = new Map<string, Uint8Array>();
    const waits: Promise<void>[] = [];
    const missing: Block[] = [];
    for (const { tx, ty } of tiles) {
      const key = `${tx},${ty}`, id = `${href}|${levelIndex}|${key}`;
      const cached = this.compressed.get(id);
      if (cached) { out.set(key, cached); continue; }
      const coming = this.pending.get(id);
      if (coming) { waits.push(coming.then((b) => { out.set(key, b); })); continue; }
      const i = ty * cols + tx;
      if (level.counts[i] > maxCompressed(level)) {
        throw new Error(`a tile the header says is ${level.counts[i]} bytes, larger than a tile could ever compress to`);
      }
      if (level.counts[i] > 0) missing.push({ offset: level.offsets[i], count: level.counts[i], key });
    }
    for (const range of mergeRanges(missing)) {
      const body = this.range(href, range.start, range.end);
      for (const block of range.blocks) {
        const id = `${href}|${levelIndex}|${block.key}`;
        const bytes = body.then((b) => b.slice(block.offset - range.start, block.offset - range.start + block.count));
        this.pending.set(id, bytes);
        bytes.then((b) => this.compressed.set(id, b), () => undefined).finally(() => this.pending.delete(id));
        waits.push(bytes.then((b) => { out.set(block.key, b); }));
      }
    }
    await Promise.all(waits);
    return out;
  }

  private async readHeader(href: string, fileSize: number | null): Promise<CogHeader> {
    const cap = (n: number) => (fileSize === null ? n : Math.min(n, fileSize));
    let size = cap(HEADER_BYTES);
    for (;;) {
      const bytes = await this.range(href, 0, size);
      try {
        return parseCog(bytes);
      } catch (e) {
        if (!(e instanceof NeedMoreBytes) || e.bytes > HEADER_MAX || cap(e.bytes) < e.bytes) throw e;
        size = cap(Math.ceil(e.bytes / 4096) * 4096);
      }
    }
  }

  /** A connection slot. A finished request hands its slot straight to the next in line, so a new request arriving
   * in between cannot slip past and make a seventh. */
  private async slot(): Promise<() => void> {
    if (this.inFlight >= MAX_IN_FLIGHT) await new Promise<void>((resolve) => this.waiting.push(resolve));
    else this.inFlight += 1;
    return () => {
      const next = this.waiting.shift();
      if (next) next();
      else this.inFlight -= 1;
    };
  }

  /** Bytes [start, end) of a file, exactly. */
  private async range(href: string, start: number, end: number): Promise<Uint8Array> {
    if (!href.startsWith(this.opts.allowedPrefix)) throw new Error(`${new URL(href).host} is not read by this page`);
    const size = end - start;
    if (this.bytes + this.reserved + size > this.opts.budget) throw new BudgetExceeded(this.opts.budget);
    const most = this.opts.maxRequests ?? MAX_REQUESTS;
    if (this.started >= most) throw new Error(`the ${most} requests allowed for this picture are used up`);
    this.started += 1;
    this.reserved += size;
    let release: (() => void) | null = null;
    try {
      release = await this.slot();
      const body = await this.fetchExactly(href, start, end);
      this.bytes += body.byteLength;
      this.requests += 1;
      for (const l of this.listeners) l(this.stats());
      return body;
    } finally {
      this.reserved -= size;
      release?.();
    }
  }

  private async fetchExactly(href: string, start: number, end: number): Promise<Uint8Array> {
    const signal = this.controller.signal;
    const pause = (attempt: number) => wait((this.opts.retryDelayMs ?? jitter)(attempt), signal);
    for (let attempt = 0; ; attempt++) {
      signal.throwIfAborted();
      let response: Response;
      try {
        response = await (this.opts.fetchImpl ?? fetch)(href, {
          headers: { Range: `bytes=${start}-${end - 1}` },
          // Never redirected: the page's policy scopes the bucket by path, and a redirect is checked by host only.
          signal, mode: "cors", credentials: "omit", referrerPolicy: "no-referrer", redirect: "error",
        });
      } catch (e) {
        if (!signal.aborted && isDroppedConnection(e) && attempt < RETRIES) { await pause(attempt); continue; }
        throw e;
      }
      if ((response.status === 503 || response.status === 500) && attempt < RETRIES) {
        await response.body?.cancel();
        await pause(attempt);
        continue;
      }
      return this.rangeBody(response, start, end);
    }
  }

  /** The bytes of a range answer, checked: 206, the range asked for (when the server lets the page read
   * Content-Range), and never more of the body held than the range is long. */
  private async rangeBody(response: Response, start: number, end: number): Promise<Uint8Array> {
    if (response.status !== 206) {
      await response.body?.cancel();
      throw new Error(`the archive answered ${response.status}, not 206 with the bytes asked for`);
    }
    const said = response.headers.get("content-range");
    const m = said ? /^bytes (\d+)-(\d+)\//.exec(said) : null;
    if (said && (!m || Number(m[1]) !== start || Number(m[2]) !== end - 1)) {
      await response.body?.cancel();
      throw new Error(`the archive sent other bytes (${said}) than the ${start}-${end - 1} asked for`);
    }
    const body = await readAtMost(response, end - start, `the archive's answer for a ${end - start} byte range`);
    if (body.byteLength !== end - start) throw new Error(`the archive sent ${body.byteLength} bytes for a ${end - start} byte range`);
    return body;
  }
}
