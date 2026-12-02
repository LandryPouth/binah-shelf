"use client";

import { useEffect } from "react";

/**
 * While `active`, a click on a link that leaves the page is held and handed to `onLeave` with
 * its address (story 03-07: unsent storefront edits). Only links inside the app are caught: a
 * closed tab or the browser's back button are not, since `beforeunload` would show the browser's
 * own dialog (no native browser components, docs/design/ui-rules.md). Decision of story 03-07,
 * kept in this one hook.
 *
 * Listens on the document in the capture phase, so it runs before React's root listener and
 * before `next/link` navigates.
 */
export function useLeaveGuard(active: boolean, onLeave: (href: string) => void): void {
  useEffect(() => {
    if (!active) return;
    function hold(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank" || link.hasAttribute("download")) return;
      const to = new URL(link.href, window.location.href);
      if (to.protocol !== "http:" && to.protocol !== "https:") return;
      // Same page, another anchor: not leaving.
      if (to.origin === window.location.origin && to.pathname === window.location.pathname && to.search === window.location.search) return;
      event.preventDefault();
      event.stopPropagation();
      onLeave(to.origin === window.location.origin ? `${to.pathname}${to.search}${to.hash}` : to.href);
    }
    document.addEventListener("click", hold, true);
    return () => document.removeEventListener("click", hold, true);
  }, [active, onLeave]);
}
