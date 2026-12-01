"use client";

import { Button } from "@binah/ui/components/button";
import { Input } from "@binah/ui/components/input";
import { Label } from "@binah/ui/components/label";
import { cn } from "@binah/ui/lib/utils";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useId, useState } from "react";
import { type AccountEmailError, resetPassword } from "@/lib/account-emails-client";
import { routes } from "@/lib/navigation";
import { AccountEmailFrame, fieldClass, linkClass, submitClass, useLinkToken } from "./account-email-frame";

/**
 * `/reset-password?token=…`: the new password. Once saved, every session of the
 * account is gone, this browser's included, and the reader signs in again.
 */
export function ResetPasswordForm({ token: linkToken }: { token: string }) {
  const token = useLinkToken(linkToken);
  const t = useTranslations("accountEmails");
  const auth = useTranslations("auth.fields");
  const router = useRouter();
  const id = useId();
  const [error, setError] = useState<AccountEmailError>();
  // Each try mounts a new alert, so the same error is announced again.
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const [shown, setShown] = useState(false);
  const [done, setDone] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const password = new FormData(event.currentTarget).get("password");
    setPending(true);
    const outcome = await resetPassword(token, typeof password === "string" ? password : "");
    setPending(false);
    setAttempt((n) => n + 1);
    if (!outcome.ok) {
      setError(outcome.error);
      return;
    }
    setDone(true);
    // Signed out by the API: the bar shows it.
    router.refresh();
  }

  // A link cut short (no token): nothing to send, say so at once.
  if (!token)
    return (
      <AccountEmailFrame title={t("link.invalidTitle")} titleEm={t("link.invalidTitleEm")}>
        <p className="text-[15px] leading-relaxed text-ink-2">{t("reset.invalid")}</p>
        <Button asChild variant="ink" className={submitClass}>
          <Link href={routes.forgotPassword}>{t("askAgain")}</Link>
        </Button>
      </AccountEmailFrame>
    );

  if (done)
    return (
      <AccountEmailFrame title={t("reset.doneTitle")} titleEm={t("reset.doneTitleEm")} focusTitle>
        <output className="block text-[15px] leading-relaxed text-ink-2">
          {t("reset.done")}
        </output>
        <Button asChild variant="ink" className={submitClass}>
          <Link href={routes.login}>{t("reset.login")}</Link>
        </Button>
      </AccountEmailFrame>
    );

  const fieldError = error === "passwordShort" || error === "passwordLong";
  return (
    <AccountEmailFrame title={t("reset.title")} titleEm={t("reset.titleEm")}>
      <p className="text-[15px] leading-relaxed text-ink-2">{t("reset.intro")}</p>
      <form noValidate onSubmit={onSubmit} className="mt-6" data-slot="reset-password-form">
        <Label htmlFor={`${id}-password`} className="mb-2 text-[13px] text-ink-2">
          {auth("password")}
        </Label>
        <div className="relative">
          <Input
            id={`${id}-password`}
            name="password"
            type={shown ? "text" : "password"}
            autoComplete="new-password"
            placeholder={auth("newPasswordPlaceholder")}
            aria-invalid={fieldError || undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            onChange={() => setError(undefined)}
            className={cn(fieldClass, "pr-24")}
          />
          <button
            type="button"
            onClick={() => setShown((value) => !value)}
            aria-label={shown ? auth("hideLabel") : auth("showLabel")}
            aria-pressed={shown}
            className="absolute top-1/2 right-1 min-h-10 -translate-y-1/2 cursor-pointer rounded-button px-3 text-[12.5px] font-medium text-accent-strong focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            {shown ? auth("hide") : auth("show")}
          </button>
        </div>
        {error ? (
          <p key={attempt} id={`${id}-error`} role="alert" className="mt-1.5 text-[13px] text-danger">
            {/* check-messages-ignore: AccountEmailError is the union of the keys of accountEmails.errors (lib/account-emails-client.ts) */}
            {t(`errors.${error}`)}{" "}
            {error === "linkInvalid" ? (
              <Link href={routes.forgotPassword} className={linkClass}>
                {t("askAgain")}
              </Link>
            ) : null}
          </p>
        ) : null}
        <Button type="submit" variant="ink" disabled={pending} aria-busy={pending || undefined} className={submitClass}>
          {pending ? t("pending") : t("reset.submit")}
        </Button>
      </form>
    </AccountEmailFrame>
  );
}
