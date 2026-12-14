"use client";

import { useEffect } from "react";
import { refreshSession } from "@/lib/session-client";

/** Seen by `sessionStorage`: one renewal per minute at most, so a renewal the server cannot use never loops. */
const TRIED_KEY = "binah.adminRenewal";
const RETRY_AFTER_MS = 60_000;

/**
 * The guichet's silent renewal (story 10-07), drawn by the site's 404 page when it may help
 * (`adminSessionRenewable`): the 404 keeps its status for everyone, and an admin whose 15-minute access
 * cookie expired gets the page loaded again once the session is renewed, which the gate then lets in.
 * A whole load, not a router refresh: Next keeps the not-found boundary on a refresh of the same path (review 2).
 * Refused or already tried within the minute: nothing, the 404 stays. It draws nothing.
 */
export function AdminSessionRenewal({ now = Date.now }: { now?: () => number }) {
  useEffect(() => {
    const last = Number(window.sessionStorage.getItem(TRIED_KEY) ?? 0);
    if (now() - last < RETRY_AFTER_MS) return;
    window.sessionStorage.setItem(TRIED_KEY, String(now()));
    let live = true;
    void refreshSession().then((ok) => {
      if (live && ok) window.location.reload();
    });
    return () => {
      live = false;
    };
  }, [now]);
  return null;
}
