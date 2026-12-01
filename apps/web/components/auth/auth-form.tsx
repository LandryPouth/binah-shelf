"use client";

import { Button } from "@binah/ui/components/button";
import { Input } from "@binah/ui/components/input";
import { Label } from "@binah/ui/components/label";
import { cn } from "@binah/ui/lib/utils";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { type FormEvent, useId, useState } from "react";
import { routes } from "@/lib/navigation";
import { type AuthErrorKey, type AuthField, type AuthMode, submitAuth } from "@/lib/auth-client";
import { PROVIDER_LABELS, type SocialNotice, type SocialProvider } from "@/lib/social";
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
  const id = useId();
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<AuthErrorKey>();
  const [pending, setPending] = useState(false);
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
    const outcome = await submitAuth(kind, values);
    if (outcome.ok) {
      onSuccess();
      return;
    }
    setPending(false);
    setErrors(outcome.fields);
    setFormError(outcome.form);
    const first = (["name", "email", "password"] as const).find((field) => outcome.fields[field]);
    if (first) form.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus();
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
          <TextField
            id={`${id}-name`}
            name="name"
            label={t("fields.name")}
            autoComplete="name"
            placeholder={t("fields.namePlaceholder")}
            error={errors.name}
          />
        )}
        <TextField
          id={`${id}-email`}
          name="email"
          type="email"
          inputMode="email"
          label={t("fields.email")}
          autoComplete={login ? "username" : "email"}
          placeholder={login ? undefined : t("fields.emailPlaceholder")}
          error={errors.email}
        />
        <PasswordField
          id={`${id}-password`}
          login={login}
          error={errors.password}
        />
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
        <p className="mt-5 text-[12.5px] leading-relaxed text-muted">
          {t.rich("signup.legal", {
            terms: (chunks) => <Link href={routes.help} className="text-ink underline underline-offset-2 hover:text-accent-strong">{chunks}</Link>,
            privacy: (chunks) => <Link href={routes.help} className="text-ink underline underline-offset-2 hover:text-accent-strong">{chunks}</Link>,
          })}{" "}
          {t("signup.sell")}{" "}
          <Link href={routes.seller} className="text-ink underline underline-offset-2 hover:text-accent-strong">
            {t("signup.sellAction")}
          </Link>
        </p>
      )}

      <p className="mt-6 border-t border-line pt-5 text-center text-[14px] text-ink-2">
        {(login ? t("login.swap") : t("signup.swap"))}{" "}
        <Link
          href={swapHref}
          replace
          scroll={false}
          className="text-accent-strong underline underline-offset-2"
        >
          {(login ? t("login.swapAction") : t("signup.swapAction"))}
        </Link>
      </p>
    </form>
  );
}

const fieldClass = "h-12 rounded-field border-line bg-surface px-3.5 text-[15px] text-ink";

function ErrorLine({ id, error }: { id: string; error?: AuthErrorKey }) {
  const t = useTranslations("auth.errors");
  if (!error) return null;
  return (
    <p id={id} className="mt-1.5 text-[13px] text-danger">
      {/* check-messages-ignore: AuthErrorKey is the union of the keys of auth.errors, typed in lib/auth-client.ts */}
      {t(error)}
    </p>
  );
}

function TextField({
  id,
  label,
  error,
  ...input
}: { id: string; label: string; error?: AuthErrorKey } & React.ComponentProps<"input">) {
  return (
    <div>
      <Label htmlFor={id} className="mb-2 text-[13px] text-ink-2">
        {label}
      </Label>
      <Input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={fieldClass}
        {...input}
      />
      <ErrorLine id={`${id}-error`} error={error} />
    </div>
  );
}

function PasswordField({ id, login, error }: { id: string; login: boolean; error?: AuthErrorKey }) {
  const t = useTranslations("auth");
  const [shown, setShown] = useState(false);
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between">
        <Label htmlFor={id} className="text-[13px] text-ink-2">
          {t("fields.password")}
        </Label>
        {login ? (
          <Link href={routes.forgotPassword} className="text-[13px] text-ink underline-offset-2 hover:text-accent-strong hover:underline">
            {t("login.forgot")}
          </Link>
        ) : null}
      </div>
      <div className="relative">
        <Input
          id={id}
          name="password"
          type={shown ? "text" : "password"}
          autoComplete={login ? "current-password" : "new-password"}
          placeholder={login ? undefined : t("fields.newPasswordPlaceholder")}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={cn(fieldClass, "pr-24")}
        />
        <button
          type="button"
          onClick={() => setShown((value) => !value)}
          aria-label={shown ? t("fields.hideLabel") : t("fields.showLabel")}
          aria-pressed={shown}
          className="absolute top-1/2 right-1 min-h-10 -translate-y-1/2 cursor-pointer rounded-button px-3 text-[12.5px] font-medium text-accent-strong focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          {shown ? t("fields.hide") : t("fields.show")}
        </button>
      </div>
      <ErrorLine id={`${id}-error`} error={error} />
    </div>
  );
}
