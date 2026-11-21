// Swapping one imagery layer for another without a blank globe in between: the new layer goes in, and the old one
// comes out only once the globe has loaded the tiles the new one queued (or after a timeout, for a slow server).

type TileProgress = { tileLoadProgressEvent: { addEventListener(f: (queued: number) => void): () => void } };

/** Calls ``settle`` once, when the globe's tile queue empties after new tiles were queued (an empty queue reported
 * before that belongs to whatever was loading already), or after ``timeoutMs``. Returns a canceller. */
export function whenLoaded(globe: TileProgress, settle: () => void, timeoutMs: number): () => void {
  let done = false, queuedSince = false;
  const stop = () => {
    done = true;
    removeListener();
    clearTimeout(timer);
  };
  const removeListener = globe.tileLoadProgressEvent.addEventListener((queued) => {
    if (done) return;
    if (queued > 0) queuedSince = true;
    else if (queuedSince) { stop(); settle(); }
  });
  const timer = setTimeout(() => { if (!done) { stop(); settle(); } }, timeoutMs);
  return () => { if (!done) stop(); };
}
