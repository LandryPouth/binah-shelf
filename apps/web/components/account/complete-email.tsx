"use client";

import { Button } from "@binah/ui/components/button";
import { Input } from "@binah/ui/components/input";
import { Label } from "@binah/ui/components/label";
import { Link, useRouter } from "@/i18n/navigation";
import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { type AccountEmailError, confirmSocialEmail, readSocialPending, requestSocialEmail } from "@/lib/account-emails-client";
import { isLocale } from "@/lib/locale";
import { routes } from "@/lib/navigation";
import { PROVIDER_LABELS, type SocialProvider } from "@/lib/social";
import { AccountEmailFrame, fieldClass, linkClass, submitClass, useLinkToken } from "./account-email-frame";

/**
 * `/complete-email`: a Google or Facebook sign-in that brought no address Binah can trust.
 * Without a token, the reader types an address and a link goes to it; with the link's
 * token, « Confirmer mon adresse » signs them in (never on arrival: a mail scanner opening
 * the link does nothing), then on to where they were going.
 */
export function CompleteEmail({ token, provider }: { token: string; provider: SocialProvider | null }) {
  const link = useLinkToken(token);
  return link ? <ConfirmStep key={link} token={link} /> : <AskStep provider={provider} />;
}

function Restart() {
  const t = useTranslations("accountEmails");
  return (
    <p className="mt-6 border-t border-line pt-5 text-center text-[14px] text-ink-2">
      <Link href={routes.login} className={linkClass}>
        {t("social.restart")}
      </Link>
    </p>
  );
}

function AskStep({ provider }: { provider: SocialProvider | null }) {
  const t = useTranslations("accountEmails");
  const pageLocale = useLocale();
  const id = useId();
  const [error, setError] = useState<AccountEmailError>();
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [expired, setExpired] = useState(false);
  // The provider gave an address (Google's outside Gmail, or Facebook's): offered in the field.
  const [offered, setOffered] = useState(false);
  const field = useRef<HTMLInputElement>(null);

  // Nothing waiting here: say so at once, no dead form. Facebook may have given an
  // address: offered, not trusted (the link still proves it).
  useEffect(() => {
    let live = true;
    void readSocialPending().then((pending) => {
      if (!live || !pending) return;
      if (!pending.waiting) setExpired(true);
      else if (pending.email && field.current && !field.current.value) {
        field.current.value = pending.email;
        setOffered(true);
      }
    });
    return () => {
      live = false;
    };
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const email = new FormData(event.currentTarget).get("email");
    setPending(true);
    const outcome = await requestSocialEmail(typeof email === "string" ? email : "", { locale: isLocale(pageLocale) ? pageLocale : undefined });
    setPending(false);
    setAttempt((n) => n + 1);
    if (outcome.ok) setSent(true);
    else if (outcome.error === "linkInvalid") setExpired(true);
    else setError(outcome.error);
  }

  if (expired)
    return (
      <AccountEmailFrame title={t("social.expiredTitle")} titleEm={t("social.expiredTitleEm")} focusTitle>
        <p className="text-[15px] leading-relaxed text-ink-2">{t("social.expired")}</p>
        <Restart />
      </AccountEmailFrame>
    );

  if (sent)
    return (
      <AccountEmailFrame title={t("forgot.sentTitle")} titleEm={t("forgot.sentTitleEm")} focusTitle>
        <output className="block text-[15px] leading-relaxed text-ink-2">{t("social.sent")}</output>
        <Restart />
      </AccountEmailFrame>
    );

  const fieldError = error === "email";
  const providerLabel = provider ? PROVIDER_LABELS[provider] : t("social.someProvider");
  return (
    <AccountEmailFrame title={t("social.title")} titleEm={t("social.titleEm")}>
      <p className="text-[15px] leading-relaxed text-ink-2">
        {offered ? t("social.introOffered", { provider: providerLabel }) : t("social.intro", { provider: providerLabel })}
      </p>
      <form noValidate onSubmit={onSubmit} className="mt-6" data-slot="complete-email-form">
        <Label htmlFor={`${id}-email`} className="mb-2 text-[13px] text-ink-2">
          {t("fields.email")}
        </Label>
        <Input
          ref={field}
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
          {pending ? t("pending") : t("social.submit")}
        </Button>
      </form>
      <Restart />
    </AccountEmailFrame>
  );
}

type ConfirmState = "idle" | "pending" | "invalid" | "failed" | { alreadyLinked: SocialProvider | null };

function ConfirmStep({ token }: { token: string }) {
  const t = useTranslations("accountEmails");
  const router = useRouter();
  const [state, setState] = useState<ConfirmState>("idle");
  // Set at once, before React re-renders: a second click in the same frame sends nothing.
  const sending = useRef(false);

  async function confirm() {
    if (sending.current) return;
    sending.current = true;
    setState("pending");
    const outcome = await confirmSocialEmail(token);
    if (outcome.ok) {
      router.replace(outcome.next);
      router.refresh();
      return;
    }
    sending.current = false;
    if (outcome.error === "alreadyLinked") setState({ alreadyLinked: outcome.provider });
    else setState(outcome.error === "linkInvalid" ? "invalid" : "failed");
  }

  if (typeof state === "object")
    return (
      <AccountEmailFrame title={t("social.alreadyLinkedTitle")} titleEm={t("social.alreadyLinkedTitleEm")} focusTitle>
        <p className="text-[15px] leading-relaxed text-ink-2">{t("social.alreadyLinked", { provider: state.alreadyLinked ?? "other" })}</p>
        <Restart />
      </AccountEmailFrame>
    );

  if (state === "invalid")
    return (
      <AccountEmailFrame title={t("link.invalidTitle")} titleEm={t("link.invalidTitleEm")} focusTitle>
        <p className="text-[15px] leading-relaxed text-ink-2">{t("social.invalid")}</p>
        <Restart />
      </AccountEmailFrame>
    );

  const pending = state === "pending";
  return (
    <AccountEmailFrame title={t("social.confirmTitle")} titleEm={t("social.confirmTitleEm")}>
      <p className="text-[15px] leading-relaxed text-ink-2">{t("social.confirmIntro")}</p>
      {state === "failed" ? (
        <p role="alert" className="mt-4 text-[13px] text-danger">
          {t("errors.failed")}
        </p>
      ) : null}
      <Button type="button" variant="ink" onClick={confirm} disabled={pending} aria-busy={pending || undefined} className={submitClass}>
        {pending ? t("pending") : state === "failed" ? t("confirm.retry") : t("confirm.submit")}
      </Button>
    </AccountEmailFrame>
  );
}
