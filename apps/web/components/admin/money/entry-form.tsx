"use client";

import type { OwnerEntries, OwnerEntryPreview } from "@binah/openapi-client";
import { Button } from "@binah/ui/components/button";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@binah/ui/components/input-group";
import { Label } from "@binah/ui/components/label";
import { Overlay } from "@binah/ui/components/overlay";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@binah/ui/components/select";
import { useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { pricingReasonError, tidyPricingReason } from "@/lib/admin-pricing";
import { useFormat } from "@/lib/format";
import { ENTRY_AMOUNT_MAX, type EntryDraft, type EntryRefusal, FEE_DAYS, feeDays, previewEntry, readAmount, recordEntry } from "@/lib/owner-entries";
import { fieldLabelClass, once, ReasonField } from "./fields";
import { useOutcomeText } from "./outcome-text";

export type EntryKind = EntryDraft["kind"];

type Errors = { days?: "daysMissing" | "daysBackwards" | "daysTooMany"; amount?: boolean; reason?: "length" | "hidden" };

/**
 * « Enregistrer des frais » and « Enregistrer un retrait » (story 08-16): a form, then its
 * confirmation, in the one Overlay. Mounted for one entry: its id is chosen before the first tap and
 * kept, so a retry after a lost answer names the same line and never writes it twice. Every amount of
 * the confirmation comes from the API.
 */
export function EntryForm({
  kind,
  lastOverDay,
  firstUncoveredDay,
  feesNotRecordedSince,
  onRecorded,
  onGone,
  onUnanswered,
  onClose,
}: {
  kind: EntryKind;
  lastOverDay: string;
  /** The first day no fee covers, however short the hole: the fee form offers the days back to it. */
  firstUncoveredDay: string | null;
  /** The same day when it is late enough to be warned of. */
  feesNotRecordedSince: string | null;
  /** Written (now, or already by an earlier answer): the list of now. */
  onRecorded: (entries: OwnerEntries) => void;
  /** The form cannot go on: signed out, or the list moved under it. */
  onGone: () => void;
  /** The list may be stale (an answer was lost, or a refusal proves a line), read it again. */
  onUnanswered: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("ownerEntries");
  const format = useFormat();
  const outcomeText = useOutcomeText();
  const id = useId();
  const amountField = useRef<HTMLInputElement>(null);
  const reasonField = useRef<HTMLTextAreaElement>(null);
  const [entryId] = useState(() => crypto.randomUUID());
  const [days] = useState(() => feeDays(lastOverDay, firstUncoveredDay));
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [refusal, setRefusal] = useState<EntryRefusal | null>(null);
  const [confirm, setConfirm] = useState<{ draft: EntryDraft; preview: OwnerEntryPreview } | null>(null);
  /** The same amount was recorded within 24 h: asked before it is written again. */
  const [same, setSame] = useState(false);
  const [pending, setPending] = useState(false);
  const fee = kind === "FEE";
  /** A write got no answer: its line may be written. */
  const lost = useRef(false);

  function back() {
    if (lost.current) onUnanswered();
    setSame(false);
    setConfirm(null);
  }

  function close() {
    if (lost.current) onUnanswered();
    onClose();
  }

  async function next() {
    if (pending) return;
    const typed = readAmount(amount, format.locale);
    const found: Errors = {
      // `days` runs newest first, one a day.
      days: !fee ? undefined : !from || !to ? "daysMissing" : from > to ? "daysBackwards" : days.indexOf(from) - days.indexOf(to) >= FEE_DAYS ? "daysTooMany" : undefined,
      amount: typed === null,
      reason: pricingReasonError(reason) ?? undefined,
    };
    setErrors(found);
    setRefusal(null);
    if (found.days || found.amount || found.reason || typed === null) {
      if (!found.days) (found.amount ? amountField : reasonField).current?.focus();
      return;
    }
    const draft: EntryDraft = { kind, amountXaf: typed, ...(fee ? { periodFrom: from, periodTo: to } : {}) };
    setPending(true);
    const answer = await previewEntry(draft);
    setPending(false);
    if (!answer.ok) {
      if (answer.error === "signedOut") onGone();
      // After a lost answer, « Rien n’a été enregistré » could be false.
      else toast.error(lost.current ? t("unanswered") : t("failed"));
      return;
    }
    const refused = answer.data.refusal;
    if (refused) setRefusal(refused);
    else setConfirm({ draft, preview: answer.data });
  }

  async function save(confirmed: boolean) {
    if (!confirm || pending) return;
    setPending(true);
    const outcome = await recordEntry({ ...confirm.draft, id: entryId, reason: tidyPricingReason(reason), ...(confirmed ? { confirmed: true } : {}) });
    setPending(false);
    if (outcome.ok) {
      toast.success(t("saved"));
      onRecorded(outcome.entries);
      return;
    }
    if (outcome.error !== "refused") {
      if (outcome.error === "unanswered") lost.current = true;
      if (outcome.error === "signedOut") onGone();
      else toast.error(lost.current ? t("unanswered") : t("failed"));
      return;
    }
    // Each of these proves a line the list may not show.
    if (outcome.refusal.code === "SAME_ENTRY_RECENTLY" || outcome.refusal.code === "PERIOD_OVERLAP") onUnanswered();
    if (outcome.refusal.code === "SAME_ENTRY_RECENTLY") setSame(true);
    else if (outcome.refusal.code === "ENTRY_ID_TAKEN") {
      // An earlier answer was lost and the form changed since: the list says what was written.
      toast.error(outcomeText(outcome.refusal));
      onGone();
    } else {
      setRefusal(outcome.refusal);
      back();
    }
  }

  const daySelect = (value: string, choose: (day: string) => void, label: string, name: string) => (
    <div>
      <Label htmlFor={`${id}-${name}`} className={fieldLabelClass}>
        {label}
      </Label>
      <Select
        value={value}
        onValueChange={(day) => {
          choose(day);
          setErrors((found) => ({ ...found, days: undefined }));
          setRefusal(null);
        }}
      >
        <SelectTrigger id={`${id}-${name}`} aria-invalid={errors.days ? true : undefined} className="w-full rounded-field border-line bg-surface px-3.5 text-[15px] text-ink data-[size=default]:h-12">
          <SelectValue placeholder={t("form.day")} />
        </SelectTrigger>
        <SelectContent>
          {days.map((day) => (
            <SelectItem key={day} value={day}>
              {format.calendarDay(day, { year: true })}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  const shown = confirm?.draft.amountXaf ?? 0;
  const amountSaid = { amount: format.price(shown) };
  const confirmTitle = fee ? t("confirm.feeTitle", amountSaid) : t("confirm.withdrawalTitle", amountSaid);
  const formTitle = fee ? t("form.feeTitle") : t("form.withdrawalTitle");

  return (
    <Overlay
      open
      onOpenChange={(isOpen) => (isOpen || pending ? undefined : close())}
      title={confirm ? confirmTitle : formTitle}
      closeLabel={t("form.cancel")}
      footer={
        confirm ? (
          <>
            <Button key="back" type="button" variant="outline" disabled={pending} onClick={(event) => once(event, back)}>
              {t("confirm.back")}
            </Button>
            <Button key={same ? "same" : "save"} type="button" disabled={pending} aria-busy={pending || undefined} onClick={(event) => once(event, () => save(same))}>
              {same ? t("same.yes") : t("confirm.save")}
            </Button>
          </>
        ) : (
          <>
            <Button key="cancel" type="button" variant="outline" disabled={pending} onClick={close}>
              {t("form.cancel")}
            </Button>
            <Button key="next" type="button" disabled={pending} aria-busy={pending || undefined} onClick={(event) => once(event, next)}>
              {t("form.next")}
            </Button>
          </>
        )
      }
    >
      {confirm ? (
        <div className="flex flex-col gap-3 pb-2">
          <p className="text-[17px] text-ink">
            {t("confirm.share", { before: format.price(confirm.preview.yourShareXaf), after: format.price(confirm.preview.yourShareAfterXaf) })}
          </p>
          {confirm.draft.periodFrom && confirm.draft.periodTo ? (
            <p className="text-[14.5px] text-ink-2">
              {t("row.fee", { from: format.calendarDay(confirm.draft.periodFrom, { year: true }), to: format.calendarDay(confirm.draft.periodTo, { year: true }) })}
            </p>
          ) : null}
          {confirm.preview.expected ? <ExpectedLine expectedXaf={confirm.preview.expected.expectedXaf} gapXaf={confirm.preview.expected.gapXaf} /> : null}
          <p className="text-[14px] break-words text-muted">{tidyPricingReason(reason)}</p>
          {same ? (
            <p role="alert" className="text-[14.5px] text-danger">
              {t("same.message", { amount: format.price(shown) })}
            </p>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-col gap-4 pb-1">
          {refusal ? (
            <p role="alert" className="text-[14px] text-danger">
              {outcomeText(refusal)}
            </p>
          ) : null}
          {fee ? (
            <div>
              <div className="grid gap-3 desktop:grid-cols-2">
                {daySelect(from, setFrom, t("form.from"), "from")}
                {daySelect(to, setTo, t("form.to"), "to")}
              </div>
              {errors.days ? (
                <p role="alert" className="mt-1.5 text-[13px] text-danger">
                  {t(`form.${errors.days}`, { max: FEE_DAYS })}
                </p>
              ) : null}
            </div>
          ) : (
            <>
              <p className="text-[14.5px] text-ink-2">{t("form.recordFirst")}</p>
              {feesNotRecordedSince ? (
                <p className="text-[14.5px] text-danger">{t("form.feesLate", { date: format.calendarDay(feesNotRecordedSince, { year: true }) })}</p>
              ) : null}
            </>
          )}
          <div>
            <Label htmlFor={`${id}-amount`} className={fieldLabelClass}>
              {fee ? t("form.feeAmount") : t("form.withdrawalAmount")}
            </Label>
            <InputGroup className="h-12 rounded-field border-line bg-surface">
              <InputGroupInput
                ref={amountField}
                id={`${id}-amount`}
                inputMode="numeric"
                autoComplete="off"
                value={amount}
                aria-invalid={errors.amount || undefined}
                aria-describedby={errors.amount ? `${id}-amount-error` : undefined}
                onChange={(event) => {
                  setAmount(event.target.value);
                  setErrors((found) => ({ ...found, amount: false }));
                  setRefusal(null);
                }}
                className="px-3.5 text-[15px] text-ink"
              />
              <InputGroupAddon align="inline-end">
                <InputGroupText>{t("form.currency")}</InputGroupText>
              </InputGroupAddon>
            </InputGroup>
            {errors.amount ? (
              <p id={`${id}-amount-error`} role="alert" className="mt-1.5 text-[13px] text-danger">
                {t("form.amountInvalid", { max: format.price(ENTRY_AMOUNT_MAX) })}
              </p>
            ) : null}
          </div>
          <ReasonField
            ref={reasonField}
            id={`${id}-reason`}
            value={reason}
            error={errors.reason ?? null}
            onChange={(value) => {
              setReason(value);
              setErrors((found) => ({ ...found, reason: undefined }));
            }}
          />
        </div>
      )}
    </Overlay>
  );
}

/** « Attendu d’après vos taux », beside what is recorded: a gap is normal and never alerts. */
export function ExpectedLine({ expectedXaf, gapXaf }: { expectedXaf: number; gapXaf: number }) {
  const t = useTranslations("ownerEntries");
  const format = useFormat();
  return <p className="text-[14.5px] text-ink-2">{t("expected", { expected: format.price(expectedXaf), gap: `${gapXaf > 0 ? "+" : ""}${format.price(gapXaf)}` })}</p>;
}
