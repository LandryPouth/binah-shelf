"use client";

import { Button } from "@binah/ui/components/button";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { confirmEmail, type Outcome } from "@/lib/account-emails-client";
import { routes } from "@/lib/navigation";
import { AccountEmailFrame, submitClass } from "./account-email-frame";

/**
 * One request per token and per page load: React's development double effect, or a
 * re-render, must not spend the link twice (the second answer would say « expired »).
 */
const attempts = new Map<string, Promise<Outcome>>();
function confirmOnce(token: string): Promise<Outcome> {
  let attempt = attempts.get(token);
  if (!attempt) {
    attempt = confirmEmail(token);
    attempts.set(token, attempt);
  }
  return attempt;
}

/** `/confirm-email?token=…`: confirms on arrival, then says so. */
export function ConfirmEmail({ token }: { token: string }) {
  const t = useTranslations("accountEmails.confirm");
  const router = useRouter();
  const [state, setState] = useState<"pending" | "done" | "invalid">("pending");

  useEffect(() => {
    let live = true;
    void confirmOnce(token).then((outcome) => {
      if (!live) return;
      setState(outcome.ok ? "done" : "invalid");
      // The reminder banner goes once the address is confirmed.
      if (outcome.ok) router.refresh();
    });
    return () => {
      live = false;
    };
  }, [token, router]);

  if (state === "pending")
    return (
      <AccountEmailFrame title={t("pendingTitle")} titleEm={t("pendingTitleEm")}>
        <output className="sr-only">
          {t("pendingTitleEm")}
        </output>
      </AccountEmailFrame>
    );
  const done = state === "done";
  return (
    <AccountEmailFrame title={done ? t("doneTitle") : t("invalidTitle")} titleEm={done ? t("doneTitleEm") : t("invalidTitleEm")}>
      <output className="block text-[15px] leading-relaxed text-ink-2">
        {done ? t("done") : t("invalid")}
      </output>
      <Button asChild variant="ink" className={submitClass}>
        <Link href={routes.home}>{t("home")}</Link>
      </Button>
    </AccountEmailFrame>
  );
}
