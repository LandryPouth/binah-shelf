"use client";

import { Button } from "@binah/ui/components/button";
import { cn } from "@binah/ui/lib/utils";
import { Link } from "@/i18n/navigation";
import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, useId, useState } from "react";
import { routes } from "@/lib/navigation";
import { type AuthErrorKey, type AuthField, type AuthMode, submitAuth } from "@/lib/auth-client";
import { isLocale } from "@/lib/locale";
import { PROVIDER_LABELS, type SocialNotice, type SocialProvider } from "@/lib/social";
import { TermsCheckbox } from "@/components/legal/terms-checkbox";
import { PasswordField, TextField } from "./fields";
import { SocialButtons } from "./social-buttons";

type Errors = Partial<Record<AuthField, AuthErrorKey>>;

/**
 * One of the two forms of the Connexion boards, in the auth modal: sign in, or create
 * an account. The modal gives the title; this is the body. `onSuccess` runs once the
 * API has set the session cookies. The configured Google and Facebook buttons come first,
 * and `notice` says why a sign-in through one of them came back here.
 */
export function AuthForm({
  kind,
  onSuccess,
  swapHref,
  providers = [],
  next = null,
  notice = null,
}: {
  kind: AuthMode;
  onSuccess: () => void;
  swapHref: string;
  providers?: SocialProvider[];
  next?: string | null;
  notice?: SocialNotice | null;
}) {
  const t = useTranslations("auth");
  const locale = useLocale();
  const id = useId();
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<AuthErrorKey>();
  const [pending, setPending] = useState(false);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const login = kind === "login";

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const values = Object.fromEntries(
      (login ? ["email", "password"] : ["name", "email", "password"]).map((field) => {
        const value = data.get(field);
        return [field, typeof value === "string" ? value : ""];
      }),
    );
    setPending(true);
    const sent = login ? values : { ...values, acceptTerms };
    const outcome = await submitAuth(kind, sent, { locale: isLocale(locale) ? locale : undefined });
    if (outcome.ok) {
      onSuccess();
      return;
    }
    setPending(false);
    setErrors(outcome.fields);
    setFormError(outcome.form);
    const first = (["name", "email", "password", "acceptTerms"] as const).find((field) => outcome.fields[field]);
    if (first === "acceptTerms") document.getElementById(`${id}-terms`)?.focus();
    else if (first) form.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus();
  }

  return (
    <form noValidate onSubmit={onSubmit} data-slot={`${kind}-form`}>
      {notice ? (
        // A cancel is the reader's choice, not an error: said quietly; the others are alerts.
        <p
          role={notice.failure === "cancelled" ? "status" : "alert"}
          className={cn("mb-4 text-[13.5px]", notice.failure === "cancelled" ? "text-ink-2" : "text-danger")}
          data-slot="social-notice"
        >
          {/* check-messages-ignore: SocialFailure is the union of the keys of auth.social.failures (lib/social.ts) */}
          {t(`social.failures.${notice.failure}`, { provider: PROVIDER_LABELS[notice.provider] })}
        </p>
      ) : null}
      <SocialButtons providers={providers} next={next} />
      <div className={cn("flex flex-col gap-5", providers.length > 0 && "mt-2.5")}>
        {login ? null : (
          <AuthTextField
            id={`${id}-name`}
            name="name"
            label={t("fields.name")}
            autoComplete="name"
            placeholder={t("fields.namePlaceholder")}
            error={errors.name}
          />
        )}
        <AuthTextField
          id={`${id}-email`}
          name="email"
          type="email"
          inputMode="email"
          label={t("fields.email")}
          autoComplete={login ? "username" : "email"}
          placeholder={login ? undefined : t("fields.emailPlaceholder")}
          error={errors.email}
        />
        <AuthPasswordField
          id={`${id}-password`}
          login={login}
          error={errors.password}
        />
        {login ? null : (
          <TermsCheckbox
            id={`${id}-terms`}
            checked={acceptTerms}
            onCheckedChange={(checked) => {
              setAcceptTerms(checked);
              setErrors((before) => ({ ...before, acceptTerms: undefined }));
            }}
            error={errors.acceptTerms ? t("errors.termsRequired") : undefined}
          />
        )}
      </div>

      {formError ? (
        <p role="alert" className="mt-4 text-[13.5px] text-danger">
          {t(`errors.${formError}`)}
        </p>
      ) : null}

      <Button
        type="submit"
        variant={login ? "ink" : "default"}
        disabled={pending}
        aria-busy={pending || undefined}
        className="mt-7 h-12 w-full rounded-button text-[15px]"
      >
        {pending ? t("pending") : (login ? t("login.submit") : t("signup.submit"))}
      </Button>

      {login ? null : (
        <p className="mt-5 text-sm leading-relaxed text-muted">
          {t("signup.phoneLater")} {t("signup.sell")}{" "}
          <Link href={routes.sellOnboarding} className="text-ink underline underline-offset-2 hover:text-accent-strong">
            {t("signup.sellAction")}
          </Link>
        </p>
      )}

      <p className="mt-5 border-t border-line pt-2.5 text-center text-[15px] text-ink-2">
        {(login ? t("login.swap") : t("signup.swap"))}{" "}
        <Link
          href={swapHref}
          replace
          scroll={false}
          className="inline-flex min-h-11 items-center rounded-button px-1 font-medium text-accent-strong underline underline-offset-2"
        >
          {(login ? t("login.swapAction") : t("signup.swapAction"))}
        </Link>
      </p>
    </form>
  );
}

function ErrorLine({ id, error }: { id: string; error?: AuthErrorKey }) {
  const t = useTranslations("auth.errors");
  if (!error) return null;
  return (
    <p id={id} className="mt-1.5 text-sm text-danger">
      {/* check-messages-ignore: AuthErrorKey is the union of the keys of auth.errors, typed in lib/auth-client.ts */}
      {t(error)}
    </p>
  );
}

function AuthTextField({ id, error, ...input }: { id: string; label: string; error?: AuthErrorKey } & React.ComponentProps<"input">) {
  return (
    <TextField id={id} invalid={Boolean(error)} describedBy={`${id}-error`} {...input}>
      <ErrorLine id={`${id}-error`} error={error} />
    </TextField>
  );
}

function AuthPasswordField({ id, login, error }: { id: string; login: boolean; error?: AuthErrorKey }) {
  const t = useTranslations("auth");
  return (
    <PasswordField
      id={id}
      name="password"
      label={t("fields.password")}
      autoComplete={login ? "current-password" : "new-password"}
      placeholder={login ? undefined : t("fields.newPasswordPlaceholder")}
      invalid={Boolean(error)}
      describedBy={error ? `${id}-error` : undefined}
      labelAside={
        login ? (
          <Link href={routes.forgotPassword} className="-mr-2 inline-flex min-h-11 items-center rounded-button px-2 text-sm text-ink underline-offset-2 hover:text-accent-strong hover:underline">
            {t("login.forgot")}
          </Link>
        ) : null
      }
    >
      <ErrorLine id={`${id}-error`} error={error} />
    </PasswordField>
  );
}
