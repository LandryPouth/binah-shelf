"use client";

import { Button } from "@binah/ui/components/button";
import { Input } from "@binah/ui/components/input";
import { Label } from "@binah/ui/components/label";
import { Link } from "@/i18n/navigation";
import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, useId, useState } from "react";
import { type AccountEmailError, requestPasswordReset } from "@/lib/account-emails-client";
import { isLocale } from "@/lib/locale";
import { routes } from "@/lib/navigation";
import { AccountEmailFrame, fieldClass, linkClass, submitClass } from "./account-email-frame";

/** `/forgot-password`: one field, then the same « regardez votre boîte mail » for any address. */
export function ForgotPasswordForm() {
  const t = useTranslations("accountEmails");
  const pageLocale = useLocale();
  const id = useId();
  const [error, setError] = useState<AccountEmailError>();
  // Each try mounts a new alert, so the same error is announced again.
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const email = new FormData(event.currentTarget).get("email");
    setPending(true);
    const outcome = await requestPasswordReset(typeof email === "string" ? email : "", { locale: isLocale(pageLocale) ? pageLocale : undefined });
    setPending(false);
    setAttempt((n) => n + 1);
    if (outcome.ok) setSent(true);
    else setError(outcome.error);
  }

  const back = (
    <p className="mt-6 border-t border-line pt-5 text-center text-[14px] text-ink-2">
      <Link href={routes.login} className={linkClass}>
        {t("forgot.back")}
      </Link>
    </p>
  );

  if (sent)
    return (
      <AccountEmailFrame title={t("forgot.sentTitle")} titleEm={t("forgot.sentTitleEm")} focusTitle>
        <output className="block text-[15px] leading-relaxed text-ink-2">
          {t("forgot.sent")}
        </output>
        {back}
      </AccountEmailFrame>
    );

  const fieldError = error === "email";
  return (
    <AccountEmailFrame title={t("forgot.title")} titleEm={t("forgot.titleEm")}>
      <p className="text-[15px] leading-relaxed text-ink-2">{t("forgot.intro")}</p>
      <form noValidate onSubmit={onSubmit} className="mt-6" data-slot="forgot-password-form">
        <Label htmlFor={`${id}-email`} className="mb-2 text-[13px] text-ink-2">
          {t("fields.email")}
        </Label>
        <Input
          id={`${id}-email`}
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          aria-invalid={fieldError || undefined}
          aria-describedby={fieldError ? `${id}-error` : undefined}
          onChange={() => setError(undefined)}
          className={fieldClass}
        />
        {error ? (
          <p key={attempt} id={`${id}-error`} role="alert" className="mt-1.5 text-[13px] text-danger">
            {/* check-messages-ignore: AccountEmailError is the union of the keys of accountEmails.errors (lib/account-emails-client.ts) */}
            {t(`errors.${error}`)}
          </p>
        ) : null}
        <Button type="submit" variant="ink" disabled={pending} aria-busy={pending || undefined} className={submitClass}>
          {pending ? t("pending") : t("forgot.submit")}
        </Button>
      </form>
      {back}
    </AccountEmailFrame>
  );
}
