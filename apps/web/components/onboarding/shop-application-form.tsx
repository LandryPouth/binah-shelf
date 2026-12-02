"use client";

import { SHOP_RULES } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { ToggleGroup, ToggleGroupItem } from "@binah/ui/components/toggle-group";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useId, useRef, useState } from "react";
import { TextField } from "@/components/auth/fields";
import { resendConfirmation } from "@/lib/account-emails-client";
import type { MyVerifiedPhone } from "@/lib/phone-verification-server";
import { type ApplicationError, type ApplicationField, submitApplication } from "@/lib/shops-client";
import { PhoneCodeStep } from "./phone-code-step";

type CityOption = { value: string; label: string };

/** Reads a form field as a string ('' when missing). */
const field = (form: HTMLFormElement, name: string) => {
  const value = new FormData(form).get(name);
  return typeof value === "string" ? value : "";
};

/**
 * « Ouvrir ma boutique », bare (story 03-01): name, city, district. Sent, the page reloads
 * and shows the pending state. An unconfirmed address cannot send (the API says 403): the
 * form says so first and offers « Renvoyer le lien ». Story 03-03 brings the full stepper.
 */
export function ShopApplicationForm({
  cities,
  emailConfirmed,
  verifiedPhone = null,
}: {
  cities: CityOption[];
  emailConfirmed: boolean;
  /** The number the account verified within 30 days: the step shows it verified (story 03-02). */
  verifiedPhone?: MyVerifiedPhone;
}) {
  const t = useTranslations("onboarding");
  const router = useRouter();
  const id = useId();
  const [city, setCity] = useState("");
  const [fields, setFields] = useState<Partial<Record<ApplicationField, ApplicationError>>>({});
  const [formError, setFormError] = useState<ApplicationError>();
  const [pending, setPending] = useState(false);
  // Each refused send counts: its errors are announced again, even when unchanged.
  const [attempt, setAttempt] = useState(0);
  const [resent, setResent] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  // The shop's number once verified by WhatsApp code (story 03-02); the step restarts (`phoneStep`) when the API no longer takes it.
  const [phone, setPhone] = useState<string | null>(verifiedPhone?.phone ?? null);
  const [phoneStep, setPhoneStep] = useState(0);
  const cityGroup = useRef<HTMLFieldSetElement>(null);
  const blocked = !emailConfirmed || formError === "emailNotConfirmed";

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    setPending(true);
    const outcome = await submitApplication({ name: field(form, "name"), city, district: field(form, "district"), phone });
    setPending(false);
    if (outcome.ok || outcome.signedOut || outcome.form === "exists") {
      // Sent (or sent from another tab): the server renders the pending state; signed out: the guard signs in.
      router.refresh();
      return;
    }
    setAttempt((n) => n + 1);
    setFields(outcome.fields);
    setFormError(outcome.form);
    if (outcome.form === "phoneNotVerified" || outcome.form === "phoneInUse") {
      setPhone(null);
      setPhoneStep((n) => n + 1);
    }
    focusFirstInvalid(form, outcome.fields);
  }

  /** Focus moves to the first field in error, in page order: name, city (its first choice), district. */
  function focusFirstInvalid(form: HTMLFormElement, refused: Partial<Record<ApplicationField, ApplicationError>>) {
    if (refused.name) form.querySelector<HTMLInputElement>('[name="name"]')?.focus();
    else if (refused.city) cityGroup.current?.querySelector<HTMLButtonElement>('[role="radio"]')?.focus();
    else if (refused.district) form.querySelector<HTMLInputElement>('[name="district"]')?.focus();
  }

  /** A field the reader changes loses its error until the next send. */
  function onChange(event: FormEvent<HTMLFormElement>) {
    // The code step's own fields are not the application's.
    if ((event.target as HTMLElement).closest("[data-phone-step]")) return;
    const name = (event.target as HTMLInputElement).name as ApplicationField;
    if (fields[name]) setFields((current) => ({ ...current, [name]: undefined }));
  }

  /** One city, never none once chosen (the group's « off » click keeps it). */
  function chooseCity(value: string) {
    if (!value) return;
    setCity(value);
    if (fields.city) setFields((current) => ({ ...current, city: undefined }));
  }

  /** One request at a time: the button waits while it runs, so a double tap sends one link. */
  async function resend() {
    if (resent === "sending") return;
    setResent("sending");
    const outcome = await resendConfirmation();
    setResent(outcome.ok ? "sent" : "failed");
  }

  const errorId = (name: ApplicationField) => `${id}-${name}-error`;
  const fieldError = (name: ApplicationField) =>
    fields[name] ? (
      <p key={attempt} id={errorId(name)} role="alert" className="mt-1.5 text-[13px] text-danger">
        {t(`errors.${fields[name]}`)}
      </p>
    ) : null;

  return (
    <form noValidate onSubmit={onSubmit} onChange={onChange} className="flex max-w-[520px] flex-col gap-5">
      {blocked && (
        <div className="border-l-2 border-line pl-4 text-[14px] text-ink-2">
          <p>{t("confirmFirst")}</p>
          {resent === "sent" ? (
            <p aria-live="polite" className="mt-2 text-ink">
              {t("resent")}
            </p>
          ) : (
            <Button
              type="button"
              variant="outline"
              className="mt-3 h-11 px-4"
              disabled={resent === "sending"}
              aria-busy={resent === "sending" || undefined}
              onClick={resend}
            >
              {t("resend")}
            </Button>
          )}
          {resent === "failed" && (
            <p role="alert" className="mt-2 text-danger">
              {t("errors.resendFailed")}
            </p>
          )}
        </div>
      )}
      <TextField
        id={`${id}-name`}
        name="name"
        label={t("fields.name")}
        autoComplete="organization"
        maxLength={SHOP_RULES.nameMax}
        invalid={Boolean(fields.name)}
        describedBy={errorId("name")}
      >
        {fieldError("name")}
      </TextField>
      <fieldset ref={cityGroup} aria-describedby={fields.city ? errorId("city") : undefined}>
        <legend id={`${id}-city-legend`} className="mb-2 text-[13px] text-ink-2">
          {t("fields.city")}
        </legend>
        <ToggleGroup
          type="single"
          value={city}
          onValueChange={chooseCity}
          spacing={2}
          aria-labelledby={`${id}-city-legend`}
          aria-invalid={fields.city ? true : undefined}
          className="flex-wrap"
        >
          {cities.map((option) => (
            <ToggleGroupItem
              key={option.value}
              value={option.value}
              variant="outline"
              className="h-11 rounded-full border-line bg-surface px-4 text-[14.5px] font-normal text-ink data-[state=on]:border-ink data-[state=on]:bg-ink data-[state=on]:text-paper data-[state=on]:hover:bg-ink data-[state=on]:hover:text-paper"
            >
              {option.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {fieldError("city")}
      </fieldset>
      <TextField
        id={`${id}-district`}
        name="district"
        label={t("fields.district")}
        maxLength={SHOP_RULES.districtMax}
        invalid={Boolean(fields.district)}
        describedBy={errorId("district")}
      >
        {fieldError("district")}
      </TextField>
      <div data-phone-step className="border-t border-line pt-6">
        <PhoneCodeStep
          key={phoneStep}
          // Restarted after a refusal (`phoneStep` > 0): the number must be verified again.
          initialVerified={phoneStep === 0 ? verifiedPhone : null}
          disabled={blocked}
          onVerified={(verified) => {
            setPhone(verified);
            if (verified && formError?.startsWith("phone")) setFormError(undefined);
          }}
        />
      </div>
      {formError && formError !== "emailNotConfirmed" && (
        <p role="alert" className="text-[13.5px] text-danger">
          {t(`errors.${formError}`)}
        </p>
      )}
      <div>
        <Button type="submit" variant="ink" disabled={pending || blocked} aria-busy={pending || undefined} className="h-12 px-6 text-[14.5px]">
          {t("submit")}
        </Button>
      </div>
    </form>
  );
}
