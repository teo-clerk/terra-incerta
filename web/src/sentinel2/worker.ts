// A background thread that inflates the Sentinel-2 file tiles it owns, cuts windows from them, and draws Cesium tiles
// from the pieces it is sent. It never fetches: the page's main thread reads every byte (broker.ts), where the
// security policy and the byte counter see it.

import { InflatedTiles, runCount, runCut, runDraw, type JobFailed, type WorkerJob } from "./job";

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<WorkerJob | { type: "config"; cacheBytes: number }>) => void) | null;
  postMessage(message: unknown, transfer?: Transferable[]): void;
};

let tiles = new InflatedTiles(32 * 1024 * 1024);

const fail = (id: number) => (error: unknown) => {
  const failed: JobFailed = { id, ok: false, message: error instanceof Error ? error.message : String(error) };
  scope.postMessage(failed);
};

scope.onmessage = (e) => {
  const msg = e.data;
  if ("type" in msg) { tiles = new InflatedTiles(msg.cacheBytes); return; }
  try {
    if (msg.kind === "cut") {
      // The pieces are fresh copies (the cache keeps its own), so they are handed over, not copied again.
      runCut(msg, tiles).then((done) => scope.postMessage(done, done.pieces.flatMap((p) => (p ? [p.data.buffer] : []))), fail(msg.id));
    } else if (msg.kind === "draw") {
      const done = runDraw(msg);
      scope.postMessage(done, [done.rgba.buffer]);
    } else {
      scope.postMessage(runCount(msg));
    }
  } catch (error) {
    fail(msg.id)(error);
  }
};
