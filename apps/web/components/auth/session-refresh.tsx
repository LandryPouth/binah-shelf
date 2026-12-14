"use client";

import { fullPageHeight } from "@binah/ui/components/states";
import { cn } from "@binah/ui/lib/utils";
import { useRouter } from "@/i18n/navigation";
import { notFound } from "next/navigation";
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
 * page is to come back, the gate waits for it: no timer. `hidden` (the guichet, story 10-07): a
 * refused or useless renewal is the site's 404, never `/login`, so the guichet's address says nothing.
 */
export function SessionRefresh({ next, hidden = false }: { next?: string; hidden?: boolean }) {
  const router = useRouter();
  const t = useTranslations("auth.session");
  const [, startTransition] = useTransition();
  const [renewed, setRenewed] = useState(false);
  const [gone, setGone] = useState(false);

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
      } else if (hidden) {
        setGone(true);
      } else if (next) {
        router.replace(loginHref(next));
      }
    });
    return () => {
      live = false;
    };
  }, [hidden, next, router]);

  // `renewed` commits with the server's answer (same transition), so this runs only once
  // the renewed page came back and the gate is still here: the server kept it.
  useEffect(() => {
    if (next && renewed && !hidden) router.replace(loginHref(next));
  }, [hidden, next, renewed, router]);

  if (hidden && (gone || renewed)) notFound();
  if (!next || hidden) return null;
  return (
    <output className={cn("grid place-items-center text-sm text-muted", fullPageHeight)}>{t("restoring")}</output>
  );
}
