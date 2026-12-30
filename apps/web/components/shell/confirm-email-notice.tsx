"use client";

import { NoticePill } from "@binah/ui/components/states";
import { MailIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@/lib/locale";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { resendConfirmation } from "@/lib/account-emails-client";

const DISMISSED_KEY = "binah:confirm-email-dismissed";

const listeners = new Set<() => void>();
function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

function readDismissed(): boolean {
  try {
    return sessionStorage.getItem(DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

/** After the reminder closes, focus goes to the page rather than falling to the body. */
function focusPage() {
  const page = document.getElementById("contenu");
  if (!page) return;
  if (!page.hasAttribute("tabindex")) page.setAttribute("tabindex", "-1");
  page.focus({ preventScroll: true });
}

/**
 * The quiet reminder of the signed-in pages while the address is not confirmed (story
 * 02-04): the dark pill of the `Etats` board, « Renvoyer le lien », and a close button
 * that hides it for this browser session. Not a warning: nothing is blocked until the
 * first order (epic 07). The server stops rendering it once `/v1/auth/me` says
 * `emailVerified`.
 */
export function ConfirmEmailNotice() {
  const t = useTranslations("accountEmails");
  const locale = useLocale() as Locale;
  // Hidden for this tab's session once closed; the server renders it shown.
  const stored = useSyncExternalStore(subscribe, readDismissed, () => false);
  const [closed, setClosed] = useState(false);
  const [state, setState] = useState<"idle" | "pending" | "sent" | "rateLimited" | "failed">("idle");
  const closeRef = useRef<HTMLButtonElement>(null);

  // « Renvoyer le lien » had focus and is gone once sent: focus the close button beside it.
  useEffect(() => {
    if (state === "sent") closeRef.current?.focus();
  }, [state]);

  if (stored || closed) return null;

  async function resend() {
    setState("pending");
    const outcome = await resendConfirmation(fetch, locale);
    if (outcome.ok) return setState("sent");
    // Declined the terms: nothing failed, the pill stays as it was.
    setState(outcome.error === "terms" ? "idle" : outcome.error === "rateLimited" ? "rateLimited" : "failed");
  }

  function dismiss() {
    setClosed(true);
    try {
      sessionStorage.setItem(DISMISSED_KEY, "1");
    } catch {
      // Storage refused: hidden until the next page load.
    }
    for (const listener of listeners) listener();
    focusPage();
  }

  const message =
    state === "sent"
      ? t("notice.sent")
      : state === "rateLimited"
        ? t("errors.rateLimited")
        : state === "failed"
          ? t("notice.failed")
          : t("notice.message");
  return (
    <NoticePill
      label={t("notice.message")}
      icon={<MailIcon aria-hidden className="size-[18px] shrink-0 max-[379px]:hidden" />}
      message={message}
      action={
        state === "sent" || state === "rateLimited"
          ? undefined
          : { label: t("notice.resend"), onClick: resend, busy: state === "pending" }
      }
      dismiss={{ label: t("notice.dismiss"), onClick: dismiss, ref: closeRef }}
      className="desktop:max-w-[520px]"
    />
  );
}
