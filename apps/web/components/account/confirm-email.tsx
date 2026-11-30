"use client";

import { Button } from "@binah/ui/components/button";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { confirmEmail } from "@/lib/account-emails-client";
import { routes } from "@/lib/navigation";
import { AccountEmailFrame, submitClass, useLinkToken } from "./account-email-frame";

type State = "idle" | "pending" | "done" | "invalid" | "failed";

/**
 * `/confirm-email?token=…`: the address is confirmed by « Confirmer mon adresse », never
 * on arrival, so a mail scanner opening the link (and running its scripts) confirms
 * nothing. One request per click; a network failure offers to try again, it is not an
 * expired link.
 */
export function ConfirmEmail({ token }: { token: string }) {
  const link = useLinkToken(token);
  // Another link starts over; the same one, rendered again without its token, does not.
  return <ConfirmEmailStep key={link} token={link} />;
}

function ConfirmEmailStep({ token }: { token: string }) {
  const t = useTranslations("accountEmails");
  const router = useRouter();
  const [state, setState] = useState<State>(token ? "idle" : "invalid");
  // Set at once, before React re-renders: a second click in the same frame sends nothing.
  const sending = useRef(false);

  async function confirm() {
    if (sending.current) return;
    sending.current = true;
    setState("pending");
    const outcome = await confirmEmail(token);
    sending.current = false;
    if (outcome.ok) {
      setState("done");
      // The reminder pill goes once the address is confirmed.
      router.refresh();
    } else setState(outcome.error === "linkInvalid" ? "invalid" : "failed");
  }

  if (state === "done" || state === "invalid") {
    const done = state === "done";
    return (
      <AccountEmailFrame
        title={done ? t("confirm.doneTitle") : t("link.invalidTitle")}
        titleEm={done ? t("confirm.doneTitleEm") : t("link.invalidTitleEm")}
        focusTitle={done || token !== ""}
      >
        <p className="text-[15px] leading-relaxed text-ink-2">{done ? t("confirm.done") : t("confirm.invalid")}</p>
        <Button asChild variant="ink" className={submitClass}>
          <Link href={routes.home}>{t("confirm.home")}</Link>
        </Button>
      </AccountEmailFrame>
    );
  }

  const pending = state === "pending";
  return (
    <AccountEmailFrame title={t("confirm.title")} titleEm={t("confirm.titleEm")}>
      <p className="text-[15px] leading-relaxed text-ink-2">{t("confirm.intro")}</p>
      {state === "failed" ? (
        <p role="alert" className="mt-4 text-[13px] text-danger">
          {t("errors.failed")}
        </p>
      ) : null}
      <Button
        type="button"
        variant="ink"
        onClick={confirm}
        disabled={pending}
        aria-busy={pending || undefined}
        className={submitClass}
      >
        {pending ? t("pending") : state === "failed" ? t("confirm.retry") : t("confirm.submit")}
      </Button>
    </AccountEmailFrame>
  );
}
