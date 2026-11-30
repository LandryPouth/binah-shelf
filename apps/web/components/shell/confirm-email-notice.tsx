"use client";

import { MailIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useSyncExternalStore } from "react";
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

/**
 * The quiet reminder of the signed-in pages while the address is not confirmed (story
 * 02-04): one line, « Renvoyer le lien », and a close button that hides it for this
 * browser session. Not a warning: nothing is blocked until the first order (epic 07).
 * The server stops rendering it once `/v1/auth/me` says `emailVerified`.
 */
export function ConfirmEmailNotice() {
  const t = useTranslations("accountEmails");
  // Hidden for this tab's session once closed; the server renders it shown.
  const stored = useSyncExternalStore(subscribe, readDismissed, () => false);
  const [closed, setClosed] = useState(false);
  const [state, setState] = useState<"idle" | "pending" | "sent" | "rateLimited" | "failed">("idle");

  if (stored || closed) return null;

  async function resend() {
    setState("pending");
    const outcome = await resendConfirmation();
    setState(outcome.ok ? "sent" : outcome.error === "rateLimited" ? "rateLimited" : "failed");
  }

  function dismiss() {
    setClosed(true);
    try {
      sessionStorage.setItem(DISMISSED_KEY, "1");
    } catch {
      // Storage refused: hidden until the next page load.
    }
    for (const listener of listeners) listener();
  }

  return (
    <aside
      aria-label={t("notice.message")}
      data-slot="confirm-email-notice"
      className="mb-6 flex items-center gap-3 border-b border-line pb-2 text-[13.5px] text-ink-2 desktop:mb-8"
    >
      <MailIcon aria-hidden className="size-4 shrink-0 text-muted" />
      <output className="block min-w-0 flex-1">
        {state === "sent" ? t("notice.sent") : t("notice.message")}
        {state === "rateLimited" ? <span className="text-danger"> · {t("errors.rateLimited")}</span> : null}
        {state === "failed" ? <span className="text-danger"> · {t("errors.failed")}</span> : null}
      </output>
      {state === "sent" ? null : (
        <button
          type="button"
          onClick={resend}
          disabled={state === "pending"}
          aria-busy={state === "pending" || undefined}
          className="min-h-11 shrink-0 cursor-pointer rounded-button px-2 font-medium text-accent-strong underline-offset-2 hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-60"
        >
          {t("notice.resend")}
        </button>
      )}
      <button
        type="button"
        onClick={dismiss}
        aria-label={t("notice.dismiss")}
        className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-button text-muted hover:text-ink focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <XIcon aria-hidden className="size-4" />
      </button>
    </aside>
  );
}
