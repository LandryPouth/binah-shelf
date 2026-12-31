"use client";

import type { PricingSettings } from "@binah/openapi-client";
import { Button } from "@binah/ui/components/button";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@binah/ui/components/input-group";
import { Label } from "@binah/ui/components/label";
import { Overlay } from "@binah/ui/components/overlay";
import { Textarea } from "@binah/ui/components/textarea";
import { useTranslations } from "next-intl";
import { type MouseEvent, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import {
  percentNumber,
  percentText,
  PRICING_REASON,
  pricingReasonError,
  RATE_FIELDS,
  RATE_RULES,
  type RateField,
  type Rates,
  readRate,
  savePricing,
} from "@/lib/admin-pricing";
import { useFormat } from "@/lib/format";

const sectionTitle = "font-mono text-[11.5px] font-medium tracking-[0.05em] text-muted uppercase";

const EXAMPLE_ROWS = [
  ["reader", "readerPaysXaf"],
  ["shop", "shopReceivesXaf"],
  ["commission", "commissionXaf"],
  ["provider", "providerFeeXaf"],
] as const;

type Form = {
  /** The settings the form was filled from: a save names them (`basedOnId`), and the confirmation compares with them. */
  base: PricingSettings;
  step: "rates" | "confirm";
  values: Record<RateField, string>;
  reason: string;
  invalid: Partial<Record<RateField, boolean>>;
  reasonError: "length" | "hidden" | null;
  message: "stale" | "unchanged" | null;
};

const typed = (settings: PricingSettings, locale: string): Record<RateField, string> => ({
  commissionRateBps: percentNumber(settings.commissionRateBps, locale),
  providerFeeBps: percentNumber(settings.providerFeeBps, locale),
  buyerShareBps: percentNumber(settings.buyerShareBps, locale),
});

/** The rates of a form whose three fields are valid, else null. */
function ratesOf(values: Record<RateField, string>): Rates | null {
  const read = RATE_FIELDS.map((field) => [field, readRate(field, values[field])] as const);
  return read.every(([, bps]) => bps !== null) ? (Object.fromEntries(read) as Rates) : null;
}

/** The second click of a double click lands on the next step's button: never a way to save unread rates. */
function once(event: MouseEvent, action: () => void) {
  if (event.detail < 2) action();
}

/**
 * « Réglages » (story 08-12): the current rates, their example on 10 000 F, the last changes, and
 * « Modifier »: a form then its confirmation in the one Overlay (a dialog on desktop, a bottom drawer
 * on a phone). Another change saved meanwhile refuses this one and fills the form with the rates of now.
 */
export function PricingSettingsPanel({ initial }: { initial: PricingSettings }) {
  const t = useTranslations("adminSettings");
  const tError = useTranslations("errors");
  const format = useFormat();
  const router = useRouter();
  const id = useId();
  const fields = useRef<Partial<Record<RateField, HTMLInputElement | null>>>({});
  const reasonField = useRef<HTMLTextAreaElement>(null);
  const [settings, setSettings] = useState(initial);
  const [form, setForm] = useState<Form | null>(null);
  const [pending, setPending] = useState(false);

  const names: Record<RateField, string> = { commissionRateBps: t("commission"), providerFeeBps: t("provider"), buyerShareBps: t("share") };
  const percent = (bps: number) => percentText(bps, format.locale);
  const number = (bps: number) => percentNumber(bps, format.locale);
  const open = () => setForm({ base: settings, step: "rates", values: typed(settings, format.locale), reason: "", invalid: {}, reasonError: null, message: null });
  const close = () => setForm(null);

  function next() {
    if (!form) return;
    const invalid = Object.fromEntries(RATE_FIELDS.filter((field) => readRate(field, form.values[field]) === null).map((field) => [field, true]));
    const reasonError = pricingReasonError(form.reason);
    const rates = ratesOf(form.values);
    if (!rates || reasonError) {
      setForm({ ...form, invalid, reasonError, message: null });
      const first = RATE_FIELDS.find((field) => invalid[field]);
      (first ? fields.current[first] : reasonField.current)?.focus();
      return;
    }
    const same = RATE_FIELDS.every((field) => rates[field] === form.base[field]);
    setForm({ ...form, invalid: {}, reasonError: null, message: same ? "unchanged" : null, step: same ? "rates" : "confirm" });
  }

  async function save() {
    const rates = form && ratesOf(form.values);
    if (!form || !rates || pending) return;
    setPending(true);
    const outcome = await savePricing({ ...rates, reason: form.reason, basedOnId: form.base.id });
    setPending(false);
    if (outcome.ok) {
      setSettings(outcome.settings);
      close();
      toast.success(t("saved"));
      router.refresh();
    } else if (outcome.error === "stale") {
      // The first step again, the fields at the rates of now, the reason kept (criterion 4).
      setSettings(outcome.settings);
      setForm({ ...form, base: outcome.settings, step: "rates", values: typed(outcome.settings, format.locale), invalid: {}, reasonError: null, message: "stale" });
      router.refresh();
    } else if (outcome.error === "unchanged") {
      setForm({ ...form, step: "rates", message: "unchanged" });
    } else if (outcome.error === "signedOut") {
      close();
      router.refresh();
    } else {
      toast.error(t("saveFailed"));
    }
  }

  const changed = form?.step === "confirm" ? ratesOf(form.values) : null;

  return (
    <div className="flex flex-col gap-10 desktop:gap-12">
      <section aria-labelledby={`${id}-rates`} className="flex flex-col gap-4 border-t border-line pt-6">
        <h2 id={`${id}-rates`} className={sectionTitle}>
          {t("rates")}
        </h2>
        <dl className="grid gap-5 desktop:grid-cols-3">
          {RATE_FIELDS.map((field) => (
            <div key={field}>
              <dt className="text-[14px] text-ink-2">{names[field]}</dt>
              <dd className="mt-1 font-serif text-[34px] leading-none text-ink tabular-nums">{percent(settings[field])}</dd>
            </div>
          ))}
        </dl>
        <p className="text-[13px] text-muted">{settings.changedAt ? t("changedAt", { date: format.dateTime(settings.changedAt) }) : t("default")}</p>
        <p className="max-w-[640px] text-[14px] text-ink-2">{t("scope")}</p>
      </section>

      <section aria-labelledby={`${id}-example`} className="flex flex-col gap-3 border-t border-line pt-6">
        <h2 id={`${id}-example`} className={sectionTitle}>
          {t("example.title", { amount: format.price(settings.example.booksXaf) })}
        </h2>
        <dl className="max-w-[520px]">
          {EXAMPLE_ROWS.map(([key, amount]) => (
            <div key={key} className="flex items-baseline justify-between gap-4 border-b border-line py-2.75">
              <dt className="text-[14.5px] text-ink-2">{t(`example.${key}`)}</dt>
              <dd className="font-mono text-[15px] whitespace-nowrap text-ink">{format.price(settings.example[amount])}</dd>
            </div>
          ))}
        </dl>
        <Button type="button" className="mt-3 h-11.5 self-start px-5.5" onClick={open}>
          {t("edit")}
        </Button>
      </section>

      <section aria-labelledby={`${id}-history`} className="flex flex-col gap-4 border-t border-line pt-6">
        <h2 id={`${id}-history`} className={sectionTitle}>
          {t("history.title")}
        </h2>
        {settings.history.length === 0 ? (
          <p className="text-[14.5px] text-muted">{t("history.empty")}</p>
        ) : (
          <ul aria-labelledby={`${id}-history`}>
            {settings.history.map((line) => (
              <li key={line.id} className="border-b border-line py-4 first:pt-0">
                <p className="flex flex-wrap gap-x-4 text-[15px] text-ink">
                  {RATE_FIELDS.map((field) => (
                    <span key={field}>{t("history.rate", { name: names[field], value: percent(line[field]) })}</span>
                  ))}
                </p>
                <p className="mt-1 text-[14px] break-words text-ink-2">{t("history.reason", { reason: line.reason })}</p>
                <p className="mt-1.5 text-[13px] text-muted">
                  {t("history.byline", {
                    actor: line.actor.type === "account" && line.actor.name ? line.actor.name : t(`history.actors.${line.actor.type === "account" ? "deleted" : line.actor.type}`),
                    date: format.dateTime(line.createdAt),
                  })}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Overlay
        open={form !== null}
        onOpenChange={(isOpen) => (isOpen ? null : close())}
        title={form?.step === "confirm" ? t("confirm.title") : t("form.title")}
        closeLabel={t("form.cancel")}
        footer={
          form?.step === "confirm" ? (
            <>
              <Button key="back" type="button" variant="outline" disabled={pending} onClick={(event) => once(event, () => setForm({ ...form, step: "rates" }))}>
                {t("confirm.back")}
              </Button>
              <Button key="save" type="button" disabled={pending} onClick={(event) => once(event, save)}>
                {t("confirm.save")}
              </Button>
            </>
          ) : (
            <>
              <Button key="cancel" type="button" variant="outline" onClick={close}>
                {t("form.cancel")}
              </Button>
              <Button key="next" type="button" onClick={(event) => once(event, next)}>
                {t("form.next")}
              </Button>
            </>
          )
        }
      >
        {form?.step === "confirm" && changed ? (
          <div className="flex flex-col gap-3 pb-2">
            <ul className="flex flex-col gap-2">
              {RATE_FIELDS.filter((field) => changed[field] !== form.base[field]).map((field) => (
                <li key={field} className="text-[15px] text-ink">
                  {t("confirm.change", { name: names[field], before: percent(form.base[field]), after: percent(changed[field]) })}
                </li>
              ))}
            </ul>
            <p className="text-[14px] text-muted">{t("scope")}</p>
          </div>
        ) : form ? (
          <div className="flex flex-col gap-4 pb-1">
            {form.message ? (
              <p role="alert" className="text-[14px] text-danger">
                {form.message === "stale" ? tError("PRICING_STALE") : tError("PRICING_UNCHANGED")}
              </p>
            ) : null}
            {RATE_FIELDS.map((field) => {
              const bounds = { min: number(0), max: number(RATE_RULES[field].max), step: number(RATE_RULES[field].step) };
              const invalid = form.invalid[field] === true;
              return (
                <div key={field}>
                  <Label htmlFor={`${id}-${field}`} className="mb-2 text-[13px] text-ink-2">
                    {names[field]}
                  </Label>
                  <InputGroup className="h-12 rounded-field border-line bg-surface">
                    <InputGroupInput
                      ref={(element) => {
                        fields.current[field] = element;
                      }}
                      id={`${id}-${field}`}
                      inputMode="decimal"
                      autoComplete="off"
                      value={form.values[field]}
                      aria-invalid={invalid || undefined}
                      aria-describedby={`${id}-${field}-bounds${invalid ? ` ${id}-${field}-error` : ""}`}
                      onChange={(event) => setForm({ ...form, values: { ...form.values, [field]: event.target.value }, invalid: { ...form.invalid, [field]: false }, message: null })}
                      className="px-3.5 text-[15px] text-ink"
                    />
                    <InputGroupAddon align="inline-end">
                      <InputGroupText>%</InputGroupText>
                    </InputGroupAddon>
                  </InputGroup>
                  <p id={`${id}-${field}-bounds`} className="mt-1.5 text-[12.5px] text-muted">
                    {t("form.bounds", bounds)}
                  </p>
                  {invalid ? (
                    <p id={`${id}-${field}-error`} role="alert" className="mt-1 text-[13px] text-danger">
                      {t("form.invalid", bounds)}
                    </p>
                  ) : null}
                </div>
              );
            })}
            <div>
              <Label htmlFor={`${id}-reason`} className="mb-2 text-[13px] text-ink-2">
                {t("form.reason")}
              </Label>
              <Textarea
                ref={reasonField}
                id={`${id}-reason`}
                value={form.reason}
                maxLength={PRICING_REASON.max}
                rows={3}
                aria-invalid={form.reasonError ? true : undefined}
                aria-describedby={`${id}-reason-hint${form.reasonError ? ` ${id}-reason-error` : ""}`}
                onChange={(event) => setForm({ ...form, reason: event.target.value, reasonError: null })}
                className="min-h-24 rounded-field border-line bg-surface px-3.5 py-3 text-[15px] text-ink"
              />
              <p id={`${id}-reason-hint`} className="mt-1.5 text-[12.5px] text-muted">
                {t("form.reasonHint", PRICING_REASON)}
              </p>
              {form.reasonError ? (
                <p id={`${id}-reason-error`} role="alert" className="mt-1 text-[13px] text-danger">
                  {form.reasonError === "hidden" ? t("form.reasonHidden") : t("form.reasonInvalid", PRICING_REASON)}
                </p>
              ) : null}
            </div>
          </div>
        ) : null}
      </Overlay>
    </div>
  );
}
