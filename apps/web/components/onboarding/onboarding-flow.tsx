"use client";

import type { ShopApplication } from "@binah/openapi-client";
import { Button } from "@binah/ui/components/button";
import { Overlay } from "@binah/ui/components/overlay";
import { cn } from "@binah/ui/lib/utils";
import { Link, useRouter } from "@/i18n/navigation";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import type { Locale } from "@/lib/locale";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { resendConfirmation } from "@/lib/account-emails-client";
import { routes } from "@/lib/navigation";
import type { MyVerifiedPhone } from "@/lib/phone-verification-server";
import {
  type ApplicationError,
  checkDraft,
  checkProfile,
  draftCreatable,
  EMPTY_PROFILE,
  type FieldErrors,
  profileComplete,
  profileOf,
  type SaveOutcome,
  type ShopProfile,
  saveDraft,
  submitApplication,
  tidy,
} from "@/lib/shops-client";
import { PhoneCodeStep } from "./phone-code-step";
import { ShopPreview } from "./shop-preview";
import { ShopStep } from "./shop-step";

const STEPS = ["account", "shop", "delivery", "payouts", "verification"] as const;
type Step = 1 | 2 | 3 | 4 | 5;

type CityOption = { value: string; label: string };

/**
 * Where a reader lands (story 03-03): step 1 before any draft, step 2 while its profile lacks a
 * field, else step 5 — steps 3 and 4 are « à venir », nothing waits there.
 */
export function resumeStep(application: ShopApplication | null): Step {
  if (!application) return 1;
  return profileComplete(profileOf(application)) ? 5 : 2;
}

/** Times of the steps read in the reader's country. */
const TIME_ZONE = "Africa/Douala";

/** « 14:32 » today; « 1 déc., 14:32 » another day (the draft saved yesterday). */
function savedTime(at: Date, format: ReturnType<typeof useFormatter>): string {
  const day = (date: Date) => format.dateTime(date, { dateStyle: "short", timeZone: TIME_ZONE });
  const sameDay = day(at) === day(new Date());
  return format.dateTime(at, { ...(!sameDay && { day: "numeric", month: "short" }), hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE });
}

/** Step 2 saves itself this long after the last change (review 1). */
const AUTOSAVE_DELAY = 1500;

const heading = "font-serif text-[40px] leading-[1.02] font-normal text-balance text-ink desktop:text-[56px] focus:outline-none";
const eyebrow = "font-mono text-[12px] tracking-[0.08em] text-muted uppercase";

/**
 * « Ouvrir ma boutique » (story 03-03, boards Vendeur-inscription and -mobile): five steps,
 * « Étape N sur 5 ». 1 the account; 2 the shop, with its live preview (beside the form on a
 * wide screen, in a drawer « Aperçu » on a phone); 3 and 4 « à venir »; 5 the WhatsApp number
 * (story 03-02), a summary and « Envoyer ma demande ». The draft is created once step 2 holds a
 * name, a city and a district, then saves itself (1.5 s after the last change, on leaving a
 * field, on « Continuer »), half-filled or not; step 5 checks every field before the send.
 * Sent, the page shows where it stands.
 */
export function OnboardingFlow({
  accountName,
  application,
  cities,
  emailConfirmed,
  verifiedPhone = null,
}: {
  accountName: string;
  /** The draft, or the application the team asked to change; null before the first save. */
  application: ShopApplication | null;
  cities: CityOption[];
  emailConfirmed: boolean;
  /** The number the account verified within 30 days: step 5 shows it verified (story 03-02). */
  verifiedPhone?: MyVerifiedPhone;
}) {
  const t = useTranslations("onboarding");
  const tStores = useTranslations("stores");
  const locale = useLocale() as Locale;
  const format = useFormatter();
  const router = useRouter();
  const id = useId();
  const [step, setStep] = useState<Step>(() => resumeStep(application));
  const [values, setValues] = useState<ShopProfile>(() => (application ? profileOf(application) : EMPTY_PROFILE));
  const [exists, setExists] = useState(Boolean(application));
  const [savedAt, setSavedAt] = useState<string | null>(application?.updatedAt ?? null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<ApplicationError>();
  const [pending, setPending] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [resent, setResent] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  // The shop's number once verified (story 03-02); the code step restarts (`phoneStep`) when the API no longer takes it.
  const [phone, setPhone] = useState<string | null>(verifiedPhone?.phone ?? null);
  const [phoneStep, setPhoneStep] = useState(0);
  const title = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const blocked = !emailConfirmed || formError === "emailNotConfirmed";
  const cityLabels = new Map(cities.map((c) => [c.value, c.label]));
  const cityName = (city: string) => cityLabels.get(city) ?? city;

  // The saves, one at a time and in order (`chain`), each of the values as they are when it runs.
  const latest = useRef({ values, exists });
  const lastSaved = useRef(application ? JSON.stringify(profileOf(application)) : null);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => {
    latest.current = { values, exists };
  }, [values, exists]);

  /**
   * Saves step 2 when it changed and can be saved; null when nothing was sent. A field the draft
   * cannot take is left out, its error shown, and the label stops claiming a save (review 2).
   */
  function persist({ keepalive = false }: { keepalive?: boolean } = {}): Promise<SaveOutcome | null> {
    const run = chain.current.then(async () => {
      const { values: now, exists: saved } = latest.current;
      const key = JSON.stringify(now);
      if (key === lastSaved.current || (!saved && !draftCreatable(now))) return null;
      const outcome = await saveDraft(now, saved, undefined, { keepalive });
      if (outcome.ok) {
        const unsaved = outcome.unsaved ?? {};
        latest.current = { ...latest.current, exists: true };
        lastSaved.current = key;
        setExists(true);
        setSavedAt(outcome.application.updatedAt);
        setSaveFailed(Object.keys(unsaved).length > 0);
        if (Object.keys(unsaved).length) setErrors((current) => ({ ...current, ...unsaved }));
      } else if (outcome.signedOut || outcome.form === "locked") router.refresh();
      else setSaveFailed(true);
      return outcome;
    });
    chain.current = run.catch(() => null);
    return run;
  }
  const save = useRef(persist);
  useEffect(() => {
    save.current = persist;
  });

  // Step 2 saves itself after the last change (review 1); a change meanwhile restarts the wait.
  useEffect(() => {
    if (step !== 2 || JSON.stringify(values) === lastSaved.current) return;
    const timer = setTimeout(() => void save.current(), AUTOSAVE_DELAY);
    return () => clearTimeout(timer);
  }, [step, values]);

  // Leaving a field of step 2 saves it at once, and shows that field's error, if any (review 2;
  // before the draft exists, an empty field is not one yet).
  useEffect(() => {
    const box = form.current;
    if (step !== 2 || !box) return;
    const leave = (event: FocusEvent) => {
      const field = (event.target as HTMLElement | null)?.getAttribute("name") as keyof ShopProfile | null;
      const { values: now, exists: saved } = latest.current;
      const error = field ? checkDraft(now, saved)[field] : undefined;
      if (field && error) setErrors((current) => ({ ...current, [field]: error }));
      void save.current();
    };
    box.addEventListener("focusout", leave);
    return () => box.removeEventListener("focusout", leave);
  }, [step]);

  // The page hidden (another app, a tab closed): the change not yet saved goes now, as a request
  // that outlives the page (review 2).
  useEffect(() => {
    if (step !== 2) return;
    const flush = () => void save.current({ keepalive: true });
    const hidden = () => {
      if (document.visibilityState === "hidden") flush();
    };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", flush);
    };
  }, [step]);

  // A new step: its heading takes the focus (never on the page's first render).
  const shownStep = useRef(step);
  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    title.current?.focus();
  }, [step]);

  function go(next: Step) {
    setFormError(undefined);
    setStep(next);
  }

  /** A field the reader changes loses its error until the next « Continuer ». */
  function change(patch: Partial<ShopProfile>) {
    setValues((current) => ({ ...current, ...patch }));
    const touched = Object.keys(patch) as (keyof ShopProfile)[];
    if (touched.some((field) => errors[field])) setErrors((current) => ({ ...current, ...Object.fromEntries(touched.map((f) => [f, undefined])) }));
  }

  /** Refused: the errors shown, focus on the first field in error (the form's order). */
  function refused(outcome: Extract<SaveOutcome, { ok: false }>) {
    if (outcome.signedOut || outcome.form === "locked") {
      // Signed out: the guard signs in; sent from another tab: the server shows where it stands.
      router.refresh();
      return;
    }
    setAttempt((n) => n + 1);
    setErrors(outcome.fields);
    setFormError(outcome.form);
    const first = Object.keys(outcome.fields)[0];
    if (!first) return;
    if (step !== 2) setStep(2);
    // After the render that shows step 2 and its errors.
    requestAnimationFrame(() => {
      const box = form.current?.querySelector<HTMLElement>(`[name="${first}"], [aria-labelledby="${id}-${first === "activityType" ? "activity" : first}-legend"] button`);
      box?.focus();
    });
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (step === 2) {
      // Half-filled moves on (review 1): only the rules of form, and a name, a city and a
      // district (never emptied once the draft exists, review 2).
      const fields = checkDraft(values, true);
      if (Object.keys(fields).length) return refused({ ok: false, fields });
      setPending(true);
      const outcome = await persist();
      setPending(false);
      if (outcome && !outcome.ok) return refused(outcome);
      // Leaving step 2: its texts shown as saved, tidied — unless the reader typed meanwhile
      // (review 2): then what they typed stays, and is saved.
      const shown = { ...values, name: tidy(values.name), tagline: tidy(values.tagline), district: tidy(values.district), address: tidy(values.address) };
      const typed = latest.current.values !== values;
      if (!typed && lastSaved.current === JSON.stringify(values)) lastSaved.current = JSON.stringify(shown);
      setValues((current) => (current === values ? shown : current));
      if (typed) void persist();
      setErrors({});
      return go(3);
    }
    if (step < 5) return go((step + 1) as Step);
    // Every field before the send; the API checks again (`APPLICATION_INCOMPLETE`).
    const missing = checkProfile(values);
    if (Object.keys(missing).length) return refused({ ok: false, fields: missing });
    setPending(true);
    const outcome = await submitApplication(phone);
    setPending(false);
    if (outcome.ok) {
      // Sent: the server renders « en cours de vérification ».
      router.refresh();
      return;
    }
    if (outcome.form === "phoneNotVerified" || outcome.form === "phoneInUse") {
      setPhone(null);
      setPhoneStep((n) => n + 1);
    }
    refused(outcome);
  }

  /** One request at a time: the button waits while it runs, so a double tap sends one link. */
  async function resend() {
    if (resent === "sending") return;
    setResent("sending");
    const outcome = await resendConfirmation(fetch, locale);
    setResent(outcome.ok ? "sent" : "failed");
  }

  const savedLabel = saveFailed ? t("saveFailed") : savedAt ? t("saved", { time: savedTime(new Date(savedAt), format) }) : null;
  const place = [tidy(values.district), values.city ? cityName(values.city) : ""].filter(Boolean).join(", ");

  return (
    <div className="flex flex-col gap-8 pb-16 desktop:gap-11 desktop:pb-24">
      <p className="flex flex-wrap items-center gap-x-1.5 text-[13.5px] text-muted desktop:justify-end">
        {savedLabel ? (
          <>
            <span aria-live="polite">{savedLabel}</span>
            <span aria-hidden="true">·</span>
          </>
        ) : null}
        <Link href={routes.help} className="text-ink underline underline-offset-2 hover:text-accent-strong">
          {t("help")}
        </Link>
      </p>
      <div className="grid items-start gap-12 wide:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[240px_minmax(0,1fr)_380px]">
        <ol aria-label={t("stepsLabel")} className="sticky top-28 hidden border-t-2 border-ink xl:block">
          {STEPS.map((name, index) => {
            const n = index + 1;
            const state = n < step ? "done" : n === step ? "now" : "next";
            return (
              <li
                key={name}
                aria-current={state === "now" ? "step" : undefined}
                className={cn(
                  "flex items-center gap-3 border-b border-line py-3.5 text-[14.5px]",
                  state === "next" ? "text-ink-2" : "text-ink",
                  state === "now" && "font-semibold",
                )}
              >
                <i
                  aria-hidden="true"
                  className={cn(
                    "inline-flex size-6.5 shrink-0 items-center justify-center rounded-full font-mono text-[12px] font-medium not-italic",
                    state === "done" && "bg-ink text-paper",
                    state === "now" && "text-accent ring-2 ring-accent ring-inset",
                    state === "next" && "ring-1 ring-line-strong ring-inset",
                  )}
                >
                  {state === "done" ? "✓" : n}
                </i>
                {t(`steps.${name}`)}
              </li>
            );
          })}
        </ol>

        <form
          ref={form}
          noValidate
          onSubmit={onSubmit} aria-labelledby={`${id}-title`} className="min-w-0">
          <div className="flex items-center justify-between gap-3">
            <p className={eyebrow}>{t("stepOf", { step })}</p>
            {step >= 2 ? (
              <Button type="button" variant="outline" className="h-11 px-4 wide:hidden" onClick={() => setPreviewOpen(true)}>
                {t("preview.open")}
              </Button>
            ) : null}
          </div>
          <h1 ref={title} id={`${id}-title`} tabIndex={-1} className={cn(heading, "mt-2.5")}>
            {step === 1 && t("account.title")}
            {step === 2 && t("shop.title")}
            {step === 3 && t("soon.delivery.title")}
            {step === 4 && t("soon.payouts.title")}
            {step === 5 && t("verification.title")}
          </h1>
          {/* The team's note: a change asked, or the reason of a refusal reopened (story 03-04). */}
          {(application?.status === "CHANGES_REQUESTED" || application?.status === "DRAFT") && application.reviewNote ? (
            <p className="mt-4 max-w-[560px] border-l-2 border-accent pl-4 text-[14.5px] text-ink">
              {application.status === "DRAFT" ? t("refusedNote", { note: application.reviewNote }) : t("changesNote", { note: application.reviewNote })}
            </p>
          ) : null}

          {step === 1 && <p className="mt-3.5 max-w-[560px] text-ink-2">{t("account.lead", { name: accountName })}</p>}
          {step === 2 && (
            <>
              <p className="mt-3.5 max-w-[560px] text-ink-2">{t("shop.lead")}</p>
              <div className="mt-7.5">
                <ShopStep id={id} values={values} errors={errors} attempt={attempt} cities={cities} onChange={change} />
              </div>
            </>
          )}
          {(step === 3 || step === 4) && (
            <div className="mt-3.5 max-w-[560px]">
              <span className="inline-flex h-6.5 items-center rounded-full bg-mist px-2.5 text-[12px] font-semibold text-ink-2">{t("soon.label")}</span>
              <p className="mt-3 text-ink-2">{step === 3 ? t("soon.delivery.lead") : t("soon.payouts.lead")}</p>
            </div>
          )}
          {step === 5 && (
            <div className="mt-3.5 flex max-w-[560px] flex-col gap-7">
              <p className="text-ink-2">{t("verification.lead")}</p>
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
              <div data-phone-step>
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
              <section aria-labelledby={`${id}-summary`} className="border-t-2 border-ink pt-4">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 id={`${id}-summary`} className="font-serif text-[28px] leading-none font-normal text-ink">
                    {t("verification.summary")}
                  </h2>
                  <Button variant="bare" type="button" onClick={() => go(2)} className="min-h-11 cursor-pointer text-[14px] font-medium text-accent-strong underline-offset-2 hover:underline">
                    {t("verification.edit")}
                  </Button>
                </div>
                <dl className="mt-2 text-[14.5px]">
                  {[
                    [t("fields.name"), tidy(values.name)],
                    [t("fields.tagline"), tidy(values.tagline)],
                    [t("fields.district"), place],
                    [t("fields.address"), tidy(values.address)],
                    [t("fields.specialities"), values.specialities.map((s) => tStores(`specialities.${s}`)).join(" · ")],
                    [t("fields.activityType"), values.activityType ? t(`activityTypes.${values.activityType}.title`) : ""],
                  ].map(([label, value]) => (
                    <div key={label} className="grid gap-0.5 border-b border-line py-3 desktop:grid-cols-[180px_minmax(0,1fr)] desktop:gap-4">
                      <dt className="text-muted">{label}</dt>
                      <dd className={cn("break-words", value ? "text-ink" : "text-muted")}>{value || t("verification.missing")}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-4 text-[14px] text-ink-2">
                  {values.activityType === "SHOP_WITH_PREMISES" ? t("verification.callWithRccm") : t("verification.call")}
                </p>
              </section>
            </div>
          )}

          {formError && formError !== "emailNotConfirmed" && (
            <p key={attempt} role="alert" className="mt-5 text-[13.5px] text-danger">
              {t(`errors.${formError}`)}
            </p>
          )}
          <div className="mt-7.5 flex flex-wrap gap-3">
            <Button
              type="submit"
              variant="ink"
              disabled={pending || (step === 5 && blocked)}
              aria-busy={pending || undefined}
              className="h-12 px-6 text-[14.5px]"
            >
              {step === 5 ? t("submit") : t("continue")}
            </Button>
            {step > 1 ? (
              <Button type="button" variant="outline" className="h-12 px-6 text-[14.5px]" onClick={() => {
                  if (step === 2) void persist();
                  go((step - 1) as Step);
                }}
              >
                {t("back")}
              </Button>
            ) : null}
          </div>
        </form>

        {step >= 2 ? (
          <aside aria-label={t("preview.title")} className="glass sticky top-28 hidden overflow-hidden rounded-sheet wide:block">
            <ShopPreview values={values} cityName={cityName} />
          </aside>
        ) : null}
      </div>
      <Overlay open={previewOpen} onOpenChange={setPreviewOpen} title={t("preview.title")} closeLabel={t("preview.close")}>
        <div className="-mx-1 overflow-hidden rounded-tile ring-1 ring-line">
          <ShopPreview values={values} cityName={cityName} />
        </div>
      </Overlay>
    </div>
  );
}
