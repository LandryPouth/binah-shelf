"use client";

import { fullPageHeight } from "@binah/ui/components/states";
import { cn } from "@binah/ui/lib/utils";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { loginHref } from "@/lib/safe-next";
import { refreshSession } from "@/lib/session-client";

/** Still on this screen this long after a successful refresh: the server could not use it. */
const STUCK_MS = 8_000;

/**
 * Renews an expired session from the browser, which alone holds the refresh cookie.
 * Renewed: the page renders again, signed in. Refused: with `next` (a private page),
 * to `/login?next=…`; without it (a public page), nothing, the page stays signed out.
 */
export function SessionRefresh({ next }: { next?: string }) {
  const router = useRouter();
  const t = useTranslations("auth.session");

  useEffect(() => {
    let live = true;
    let stuck: ReturnType<typeof setTimeout> | undefined;
    void refreshSession().then((renewed) => {
      if (!live) return;
      if (renewed) {
        router.refresh();
        if (next) stuck = setTimeout(() => router.replace(loginHref(next)), STUCK_MS);
      } else if (next) {
        router.replace(loginHref(next));
      }
    });
    return () => {
      live = false;
      clearTimeout(stuck);
    };
  }, [next, router]);

  if (!next) return null;
  return (
    <output className={cn("grid place-items-center text-sm text-muted", fullPageHeight)}>{t("restoring")}</output>
  );
}
