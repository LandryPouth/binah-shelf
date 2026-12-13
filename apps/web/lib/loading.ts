"use client";

import { useTopLoader } from "nextjs-toploader";
import { useCallback, useRef } from "react";

/**
 * The top loading bar around an awaited action (story 16-02): `trackLoading(promise)` starts the
 * bar, finishes it when the promise settles, success or failure, and hands the promise back
 * untouched, so the caller still sees its value or its rejection. An action quicker than the
 * bar's first frame may finish before it shows: accepted. Used at the shared submit paths (add
 * to cart, « Payer », seller saves, order accept / refuse, account forms), never on quick
 * toggles such as the heart.
 */
export function useTrackLoading(): <T>(promise: Promise<T>) => Promise<T> {
  // The library hands a new object each render: the first one is kept, so the helper stays stable.
  const loader = useRef(useTopLoader()).current;
  return useCallback(
    <T,>(promise: Promise<T>) => {
      loader.start();
      return promise.finally(() => loader.done());
    },
    [loader],
  );
}
