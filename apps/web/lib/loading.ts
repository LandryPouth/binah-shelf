"use client";

import { useTopLoader } from "nextjs-toploader";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";

/**
 * The top loading bar around an awaited action (story 16-02): `trackLoading(promise)` starts the
 * bar, finishes it when the promise settles, success or failure, and hands the promise back
 * untouched, so the caller still sees its value or its rejection. An action quicker than the
 * bar's first frame may finish before it shows: accepted. Used at the shared submit paths (add
 * to cart, « Payer », seller saves, order accept / refuse, account forms), never on quick
 * toggles such as the heart.
 *
 * There is one bar for the page (NProgress is global): an action that settles while a link's
 * navigation runs finishes that bar too, and the next navigation starts it again. After « Payer »
 * the bar visibly goes back to its start when `router.push` follows: accepted, a bar per
 * pending piece of work is more than the owner asked for (review round 1, P3).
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

/**
 * `router.refresh()` with the top bar until the refreshed page is on screen (review round 1,
 * P3): after « Accepter » or « Colis prêt », the server's new data is the slow half on a phone.
 * The refresh runs in a transition, and the bar finishes when the transition does.
 */
export function useRefreshWithLoading(): () => void {
  const router = useRouter();
  // The library hands a new object each render: the first one is kept, so the helper stays stable.
  const [loader] = useState(useTopLoader());
  const [refreshing, startTransition] = useTransition();
  const running = useRef(false);
  useEffect(() => {
    if (refreshing || !running.current) return;
    running.current = false;
    loader.done();
  }, [refreshing, loader]);
  return useCallback(() => {
    running.current = true;
    loader.start();
    startTransition(() => router.refresh());
  }, [router, loader]);
}
