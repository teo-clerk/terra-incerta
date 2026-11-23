// One picture fetched as bytes and shown from a blob URL (a road camera's, a street photo's), so the browser's own
// image loader never asks a picture host and nothing lands in its cache. Asked once on mount and again on each
// ask(); the last picture stays on screen until the next replaces it. The blob URL is made and let go by one effect
// keyed on the picture, so none outlives its picture, even one that arrives as the component goes. An answer to a
// request that was stopped is dropped.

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
  const [got, setGot] = useState<{ picture: T | null; loading: boolean; error: string | null }>({ picture: null, loading: true, error: null });
  const [shown, setShown] = useState<BlobPictureState<T>["shown"]>(null);
  useEffect(() => {
    const stop = new AbortController();
    fetcher(key, stop.signal).then((picture) => {
      if (!stop.signal.aborted) setGot({ picture, loading: false, error: null });
    }, (e: unknown) => {
      if (!stop.signal.aborted) setGot((s) => ({ ...s, loading: false, error: failureWords(e) }));
    });
    return () => stop.abort();
  }, [key, asked, fetcher, failureWords]);
  const picture = got.picture;
  useEffect(() => {
    if (!picture) return undefined;
    const url = URL.createObjectURL(picture.blob);
    setShown({ url, picture });
    return () => URL.revokeObjectURL(url);
  }, [picture]);
  const ask = useCallback(() => { setGot((s) => ({ ...s, loading: true, error: null })); setAsked((n) => n + 1); }, []);
  return { state: { shown, loading: got.loading, error: got.error }, ask };
}
