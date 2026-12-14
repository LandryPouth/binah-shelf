"use client";

import { Button } from "@binah/ui/components/button";
import { Overlay } from "@binah/ui/components/overlay";
import { useRouter } from "@/i18n/navigation";
import { useTrackLoading } from "@/lib/loading";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import type { Locale } from "@/lib/locale";
import { type FormEvent, type ReactNode, useId, useState } from "react";
import { PasswordField, TextField } from "@/components/auth/fields";
import {
  type AccountError,
  type AccountOutcome,
  changePassword,
  deleteAccount,
  type PasswordOutcome,
  rename,
} from "@/lib/account-client";
import { routes } from "@/lib/navigation";
import { PROVIDER_LABELS, type SocialProvider, socialHref } from "@/lib/social";

const footerButton = "h-11.5 px-5.5";

type FormOverlayProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called once the API said yes. */
  onDone: () => void;
};

/** Reads a form field as a string ('' when missing). */
const field = (form: HTMLFormElement, name: string) => {
  const value = new FormData(form).get(name);
  return typeof value === "string" ? value : "";
};

/**
 * An Overlay whose body is a form: its footer buttons submit it, the error shows under the
 * fields (`role="alert"`, announced again on each try), the buttons wait while it sends.
 * A session gone for good (« signedOut ») reloads the page, which sends the reader to sign
 * in; « reauth » offers the Google or Facebook sign-in that unlocks the action again.
 */
function FormOverlay<O extends AccountOutcome | PasswordOutcome>({
  open,
  onOpenChange,
  onDone,
  title,
  description,
  submitLabel,
  cancelLabel,
  destructive,
  reauthWith = [],
  submit,
  children,
}: Omit<FormOverlayProps, "onDone"> & {
  onDone: (outcome: Extract<O, { ok: true }>) => void;
  title: string;
  description?: string;
  submitLabel: string;
  cancelLabel: string;
  destructive?: boolean;
  /** The services that can unlock the action again (a recent sign-in). */
  reauthWith?: SocialProvider[];
  submit: (form: HTMLFormElement) => Promise<O>;
  children: (state: { errorId: string | undefined; invalid: AccountError | undefined; clear: () => void }) => ReactNode;
}) {
  const t = useTranslations("myAccount");
  const shell = useTranslations("shell");
  const format = useFormatter();
  const router = useRouter();
  const trackLoading = useTrackLoading();
  // « Google », « Facebook » or « Google ou Facebook »: only the services that can unlock it.
  const reauthProviders = format.list(
    reauthWith.map((provider) => PROVIDER_LABELS[provider]),
    { type: "disjunction" },
  );
  const formId = useId();
  const [error, setError] = useState<AccountError>();
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(false);

  function change(next: boolean) {
    if (!next) setError(undefined);
    onOpenChange(next);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    const outcome = await trackLoading(submit(event.currentTarget));
    setPending(false);
    setAttempt((n) => n + 1);
    if (!outcome.ok) {
      setError(outcome.error);
      if (outcome.error === "signedOut") router.refresh();
      return;
    }
    setError(undefined);
    onDone(outcome as Extract<O, { ok: true }>);
  }

  const errorId = error ? `${formId}-error` : undefined;
  return (
    <Overlay
      open={open}
      onOpenChange={change}
      title={title}
      description={description}
      closeLabel={shell("close")}
      footer={
        <>
          <Button type="button" variant="outline" className={footerButton} onClick={() => change(false)}>
            {cancelLabel}
          </Button>
          <Button
            type="submit"
            form={formId}
            variant={destructive ? "destructive" : "ink"}
            disabled={pending}
            aria-busy={pending || undefined}
            className={footerButton}
          >
            {submitLabel}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        {children({ errorId, invalid: error, clear: () => setError(undefined) })}
        {error ? (
          <p key={attempt} id={errorId} role="alert" className="text-[13px] text-danger">
            {/* check-messages-ignore: AccountError is the union of the keys of myAccount.errors (lib/account-client.ts) */}
            {t(`errors.${error}`, { providers: reauthProviders, word: t("delete.word") })}
          </p>
        ) : null}
        {error === "reauth" && reauthWith.length ? (
          <div className="flex flex-wrap gap-2.5" data-slot="reauth">
            {reauthWith.map((provider) => (
              <Button key={provider} asChild variant="outline" className="h-11.5 px-5.5">
                <a href={socialHref(provider, routes.account)}>{t("reauth.again", { provider: PROVIDER_LABELS[provider] })}</a>
              </Button>
            ))}
          </div>
        ) : null}
      </form>
    </Overlay>
  );
}

export function NameOverlay({ name, ...props }: FormOverlayProps & { name: string }) {
  const t = useTranslations("myAccount.profile");
  const auth = useTranslations("auth.fields");
  const id = useId();
  return (
    <FormOverlay<AccountOutcome>
      {...props}
      title={t("nameTitle")}
      description={t("nameDescription")}
      submitLabel={t("save")}
      cancelLabel={t("cancel")}
      submit={(form) => rename(field(form, "name"))}
    >
      {({ errorId, invalid, clear }) => (
        <TextField
          id={`${id}-name`}
          name="name"
          label={auth("name")}
          defaultValue={name}
          autoComplete="name"
          describedBy={errorId}
          invalid={invalid === "nameMissing" || invalid === "nameLong"}
          onChange={clear}
        />
      )}
    </FormOverlay>
  );
}

type GuardedProps = Omit<FormOverlayProps, "onDone"> & {
  hasPassword: boolean;
  /** The linked services: without a password, a recent sign-in with one of them is the proof. */
  providers: SocialProvider[];
};

/**
 * A first password (an account opened with Google or Facebook) asks for no current one,
 * but a sign-in with that service of less than 10 minutes. `onDone` learns whether this
 * device is still signed in.
 */
export function PasswordOverlay({
  hasPassword,
  providers,
  anyProvider,
  onDone,
  ...props
}: GuardedProps & { anyProvider: string; onDone: (staysSignedIn: boolean) => void }) {
  const t = useTranslations("myAccount.password");
  const locale = useLocale() as Locale;
  const profile = useTranslations("myAccount.profile");
  const auth = useTranslations("auth.fields");
  const id = useId();
  return (
    <FormOverlay<PasswordOutcome>
      {...props}
      onDone={(outcome) => onDone(outcome.staysSignedIn)}
      title={hasPassword ? t("changeTitle") : t("chooseTitle")}
      description={hasPassword ? t("description") : t("chooseDescription", { providers: anyProvider })}
      submitLabel={t("submit")}
      cancelLabel={profile("cancel")}
      reauthWith={providers}
      submit={(form) => changePassword(hasPassword ? field(form, "current") : null, field(form, "new"), fetch, locale)}
    >
      {({ errorId, invalid, clear }) => (
        <>
          {hasPassword ? (
            <PasswordField
              id={`${id}-current`}
              name="current"
              label={t("current")}
              autoComplete="current-password"
              describedBy={invalid === "passwordMissing" || invalid === "wrongPassword" ? errorId : undefined}
              invalid={invalid === "passwordMissing" || invalid === "wrongPassword"}
              onChange={clear}
            />
          ) : null}
          <PasswordField
            id={`${id}-new`}
            name="new"
            label={t("new")}
            placeholder={auth("newPasswordPlaceholder")}
            autoComplete="new-password"
            describedBy={invalid === "passwordShort" || invalid === "passwordLong" ? errorId : undefined}
            invalid={invalid === "passwordShort" || invalid === "passwordLong"}
            onChange={clear}
          />
        </>
      )}
    </FormOverlay>
  );
}

/**
 * Deleting asks for the page's word typed (« SUPPRIMER » on /fr, « DELETE » on /en: `delete.word`,
 * story 12-08), and the current password when the account has
 * one (otherwise a Google or Facebook sign-in of less than 10 minutes): the API checks both.
 */
export function DeleteOverlay({ hasPassword, providers, onDone, ...props }: GuardedProps & { onDone: () => void }) {
  const t = useTranslations("myAccount.delete");
  const locale = useLocale() as Locale;
  const id = useId();
  return (
    <FormOverlay<AccountOutcome>
      {...props}
      onDone={onDone}
      destructive
      title={t("title")}
      description={t("description")}
      submitLabel={t("submit")}
      cancelLabel={t("cancel")}
      reauthWith={providers}
      submit={(form) => deleteAccount(field(form, "confirmation"), t("word"), hasPassword ? field(form, "current") : null, fetch, locale)}
    >
      {({ errorId, invalid, clear }) => (
        <>
          {hasPassword ? (
            <PasswordField
              id={`${id}-current`}
              name="current"
              label={t("current")}
              autoComplete="current-password"
              describedBy={invalid === "passwordMissing" || invalid === "wrongPassword" ? errorId : undefined}
              invalid={invalid === "passwordMissing" || invalid === "wrongPassword"}
              onChange={clear}
            />
          ) : null}
          <TextField
            id={`${id}-confirmation`}
            name="confirmation"
            label={t("field", { word: t("word") })}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            describedBy={errorId}
            invalid={invalid === "confirmation"}
            onChange={clear}
          />
        </>
      )}
    </FormOverlay>
  );
}
