"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { refreshSession } from "@/lib/session-client";

/** Seen by `sessionStorage`: one renewal per minute at most, so a renewal the server cannot use never loops. */
const TRIED_KEY = "binah.adminRenewal";
const RETRY_AFTER_MS = 60_000;

/**
 * The guichet's silent renewal (story 10-07, review 1), drawn by the site's 404 page only when it may help
 * (`adminSessionRenewable`): the 404 keeps its status for everyone, and an admin whose 15-minute access
 * cookie expired gets the page rendered again once the session is renewed, which the gate then lets in.
 * Refused or already tried within the minute: nothing, the 404 stays. It draws nothing.
 */
export function AdminSessionRenewal({ now = Date.now }: { now?: () => number }) {
  const router = useRouter();
  useEffect(() => {
    const last = Number(window.sessionStorage.getItem(TRIED_KEY) ?? 0);
    if (now() - last < RETRY_AFTER_MS) return;
    window.sessionStorage.setItem(TRIED_KEY, String(now()));
    let live = true;
    void refreshSession().then((ok) => {
      if (live && ok) router.refresh();
    });
    return () => {
      live = false;
    };
  }, [now, router]);
  return null;
}
