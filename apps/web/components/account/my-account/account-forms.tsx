"use client";

import { Button } from "@binah/ui/components/button";
import { Input } from "@binah/ui/components/input";
import { Label } from "@binah/ui/components/label";
import { Overlay } from "@binah/ui/components/overlay";
import { useTranslations } from "next-intl";
import { type ComponentProps, type FormEvent, type ReactNode, useId, useState } from "react";
import { type AccountError, type AccountOutcome, changePassword, DELETE_WORD, deleteAccount, rename } from "@/lib/account-client";

const fieldClass = "h-12 rounded-field border-line bg-surface px-3.5 text-[15px] text-ink";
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
 */
function FormOverlay({
  open,
  onOpenChange,
  onDone,
  title,
  description,
  submitLabel,
  cancelLabel,
  destructive,
  submit,
  children,
}: FormOverlayProps & {
  title: string;
  description?: string;
  submitLabel: string;
  cancelLabel: string;
  destructive?: boolean;
  submit: (form: HTMLFormElement) => Promise<AccountOutcome>;
  children: (state: { errorId: string | undefined; invalid: AccountError | undefined; clear: () => void }) => ReactNode;
}) {
  const t = useTranslations("myAccount");
  const shell = useTranslations("shell");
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
    const outcome = await submit(event.currentTarget);
    setPending(false);
    setAttempt((n) => n + 1);
    if (!outcome.ok) {
      setError(outcome.error);
      return;
    }
    setError(undefined);
    onDone();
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
            {t(`errors.${error}`)}
          </p>
        ) : null}
      </form>
    </Overlay>
  );
}

function TextField({
  id,
  label,
  errorId,
  invalid,
  onInput,
  ...input
}: {
  id: string;
  label: string;
  errorId: string | undefined;
  invalid: boolean;
  onInput: () => void;
} & Omit<ComponentProps<typeof Input>, "id" | "onInput">) {
  return (
    <div>
      <Label htmlFor={id} className="mb-2 text-[13px] text-ink-2">
        {label}
      </Label>
      <Input
        id={id}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? errorId : undefined}
        onChange={onInput}
        className={fieldClass}
        {...input}
      />
    </div>
  );
}

export function NameOverlay({ name, ...props }: FormOverlayProps & { name: string }) {
  const t = useTranslations("myAccount.profile");
  const auth = useTranslations("auth.fields");
  const id = useId();
  return (
    <FormOverlay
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
          errorId={errorId}
          invalid={invalid === "nameMissing" || invalid === "nameLong"}
          onInput={clear}
        />
      )}
    </FormOverlay>
  );
}

/** A first password (an account opened with Google or Facebook) asks for no current one. */
export function PasswordOverlay({ hasPassword, ...props }: FormOverlayProps & { hasPassword: boolean }) {
  const t = useTranslations("myAccount.password");
  const profile = useTranslations("myAccount.profile");
  const auth = useTranslations("auth.fields");
  const id = useId();
  return (
    <FormOverlay
      {...props}
      title={hasPassword ? t("changeTitle") : t("chooseTitle")}
      description={t("description")}
      submitLabel={t("submit")}
      cancelLabel={profile("cancel")}
      submit={(form) => changePassword(hasPassword ? field(form, "current") : null, field(form, "new"))}
    >
      {({ errorId, invalid, clear }) => (
        <>
          {hasPassword ? (
            <TextField
              id={`${id}-current`}
              name="current"
              type="password"
              label={t("current")}
              autoComplete="current-password"
              errorId={errorId}
              invalid={invalid === "passwordMissing" || invalid === "wrongPassword"}
              onInput={clear}
            />
          ) : null}
          <TextField
            id={`${id}-new`}
            name="new"
            type="password"
            label={t("new")}
            placeholder={auth("newPasswordPlaceholder")}
            autoComplete="new-password"
            errorId={errorId}
            invalid={invalid === "passwordShort" || invalid === "passwordLong"}
            onInput={clear}
          />
        </>
      )}
    </FormOverlay>
  );
}

/** Deleting asks for « SUPPRIMER », typed: the API checks the word too. */
export function DeleteOverlay(props: FormOverlayProps) {
  const t = useTranslations("myAccount.delete");
  const id = useId();
  return (
    <FormOverlay
      {...props}
      destructive
      title={t("title")}
      description={t("description")}
      submitLabel={t("submit")}
      cancelLabel={t("cancel")}
      submit={(form) => deleteAccount(field(form, "confirmation"))}
    >
      {({ errorId, invalid, clear }) => (
        <TextField
          id={`${id}-confirmation`}
          name="confirmation"
          label={t("field")}
          placeholder={DELETE_WORD}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          errorId={errorId}
          invalid={invalid === "confirmation"}
          onInput={clear}
        />
      )}
    </FormOverlay>
  );
}
