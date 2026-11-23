// One picture fetched as bytes and shown from a blob URL (a road camera's, a street photo's), so the browser's own
// image loader never asks a picture host and nothing lands in its cache. Asked once on mount and again on each
// ask(); the last picture stays on screen until the next replaces it, and its blob URL is let go once it has left
// the screen (or on unmount). An answer to a request that was stopped is dropped.

import { useCallback, useEffect, useState } from "react";

export interface BlobPictureState<T extends { blob: Blob }> {
  shown: { url: string; picture: T } | null;
  loading: boolean;
  error: string | null;
}

/** `fetcher` and `failureWords` should be module-level functions, so that only `key` and a press ask again. */
export function useBlobPicture<T extends { blob: Blob }>(
  key: string,
  fetcher: (key: string, signal: AbortSignal) => Promise<T>,
  failureWords: (e: unknown) => string,
): { state: BlobPictureState<T>; ask: () => void } {
  const [asked, setAsked] = useState(0);
  const [state, setState] = useState<BlobPictureState<T>>({ shown: null, loading: true, error: null });
  useEffect(() => {
    const stop = new AbortController();
    fetcher(key, stop.signal).then((picture) => {
      if (stop.signal.aborted) return;
      setState({ shown: { url: URL.createObjectURL(picture.blob), picture }, loading: false, error: null });
    }, (e: unknown) => {
      if (!stop.signal.aborted) setState((s) => ({ ...s, loading: false, error: failureWords(e) }));
    });
    return () => stop.abort();
  }, [key, asked, fetcher, failureWords]);
  const url = state.shown?.url;
  useEffect(() => (url ? () => URL.revokeObjectURL(url) : undefined), [url]);
  const ask = useCallback(() => { setState((s) => ({ ...s, loading: true, error: null })); setAsked((n) => n + 1); }, []);
  return { state, ask };
}
