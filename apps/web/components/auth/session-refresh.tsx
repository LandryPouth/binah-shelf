"use client";

import { fullPageHeight } from "@binah/ui/components/states";
import { cn } from "@binah/ui/lib/utils";
import { useRouter } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { loginHref } from "@/lib/safe-next";
import { refreshSession } from "@/lib/session-client";

/**
 * Renews an expired session from the browser, which alone holds the refresh cookie.
 * Renewed: the page renders again, signed in. Refused: with `next` (a private page),
 * to `/login?next=…`; without it (a public page), nothing, the page stays signed out.
 * Renewed but the server still answers with this gate once the page came back (it could
 * not use the new cookies): to `/login` too, never a second refresh. However slow the
 * page is to come back, the gate waits for it: no timer.
 */
export function SessionRefresh({ next }: { next?: string }) {
  const router = useRouter();
  const t = useTranslations("auth.session");
  const [, startTransition] = useTransition();
  const [renewed, setRenewed] = useState(false);

  useEffect(() => {
    let live = true;
    void refreshSession().then((ok) => {
      if (!live) return;
      if (ok) {
        // Committed together with the server's new answer, never before it.
        startTransition(() => {
          setRenewed(true);
          router.refresh();
        });
      } else if (next) {
        router.replace(loginHref(next));
      }
    });
    return () => {
      live = false;
    };
  }, [next, router]);

  // `renewed` commits with the server's answer (same transition), so this runs only once
  // the renewed page came back and the gate is still here: the server kept it.
  useEffect(() => {
    if (next && renewed) router.replace(loginHref(next));
  }, [next, renewed, router]);

  if (!next) return null;
  return (
    <output className={cn("grid place-items-center text-sm text-muted", fullPageHeight)}>{t("restoring")}</output>
  );
}
