"use client";

import type { PayoutNumberView } from "@binah/openapi-client";
import { AlertOverlay } from "@binah/ui/components/alert-overlay";
import { Button } from "@binah/ui/components/button";
import { Input } from "@binah/ui/components/input";
import { Label } from "@binah/ui/components/label";
import { useFormatter, useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { PasswordField } from "@/components/auth/fields";
import { CodeBoxes } from "@/components/onboarding/code-boxes";
import { PayoutNotice } from "@/components/seller/payout-notice";
import { errorText } from "@/lib/api-errors";
import { unbroken, useFormat } from "@/lib/format";
import { routes } from "@/lib/navigation";
import { answerPayoutHolder, cancelPayoutNumber, type PayoutResult, readPayoutNumber, resendPayoutCode, submitPayoutNumber, verifyPayoutCode } from "@/lib/payout-number";
import { PROVIDER_LABELS, type SocialProvider, socialHref } from "@/lib/social";

const SECTION_TITLE = "font-serif text-[clamp(26px,2.6vw,34px)] leading-tight font-normal text-ink";
const ACTION = "h-11 px-5 text-[14.5px]";
const NOTE = "max-w-[60ch] text-[14.5px] text-ink-2";

/** Refusals after which the page's state is out of date: it is read again. */
const MOVED = new Set(["PAYOUT_NUMBER_STALE", "PAYOUT_NUMBER_NOT_FOUND", "PAYOUT_NUMBER_ALREADY_ACTIVE", "PAYOUT_NUMBER_CHANGE_PENDING", "PAYOUT_NUMBER_EXPIRED"]);

/**
 * « Réglages » › Versements (story 08-05, board Vendeur-reglages): the number the shop is paid on,
 * and the way to set or change it: the number, the code sent to its WhatsApp, the holder's name
 * read at the operator (« c'est bien vous ? »), then paid at once (the first) or in 72 h (a change).
 * The API decides everything; this only shows where the number stands. Numbers are masked. A new
 * number asks for the password, as deleting the account does (an account without one: a Google or
 * Facebook sign-in of less than 10 minutes). A shop that is not approved (`canEdit` false) only drops,
 * and no sentence says a number is paid: nothing is.
 */
export function PayoutSettings({ payout: initial, proof }: { payout: PayoutNumberView; proof: { hasPassword: boolean; providers: SocialProvider[] } }) {
  const t = useTranslations("sellerSettings.payout");
  const tAll = useTranslations();
  const format = useFormat();
  const formatter = useFormatter();
  const [payout, setPayout] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [reauth, setReauth] = useState(false);
  const [code, setCode] = useState("");
  const [wrong, setWrong] = useState(false);
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState<"change" | "cancel" | null>(null);
  const { active, pending, refused, blockedNumbers, notice, canEdit, holderCheckOpen } = payout;
  // A block the lines below already say, with their reason, is not said twice.
  const saidBelow = blockedNumbers.length > 0 && notice?.blockedAt;
  // « Google », « Facebook » or « Google ou Facebook ».
  const providers = formatter.list(
    proof.providers.map((provider) => PROVIDER_LABELS[provider]),
    { type: "disjunction" },
  );

  async function run(write: () => Promise<PayoutResult>): Promise<PayoutNumberView | null> {
    if (busy) return null;
    setBusy(true);
    setError(null);
    setReauth(false);
    const result = await write();
    if (result.ok) {
      setPayout(result.payout);
      setCode("");
      setWrong(false);
      setEditing(false);
      setPhone("");
      setPassword("");
      setBusy(false);
      return result.payout;
    }
    // The API's « Email ou mot de passe incorrect » is the sign-in's: here only the password was typed.
    setError(result.failure.code === "INVALID_CREDENTIALS" ? t("password.wrong") : errorText(tAll, result.failure));
    setReauth(result.failure.code === "REAUTH_REQUIRED");
    if (MOVED.has(result.failure.code ?? "")) {
      const now = await readPayoutNumber();
      if (now.ok) setPayout(now.payout);
    }
    setBusy(false);
    return null;
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (phone.trim() && (!proof.hasPassword || password)) void run(() => submitPayoutNumber(phone, proof.hasPassword ? password : null));
  };

  const verify = async (id: string, typed: string) => {
    if (!(await run(() => verifyPayoutCode(id, typed)))) setWrong(true);
  };

  const answer = async (id: string, confirm: boolean) => {
    const next = await run(() => answerPayoutHolder(id, confirm));
    if (next && !next.pending) toast.success(t("saved"));
  };

  /** The number on its way is dropped; with an active one, the form opens for another. */
  const drop = async (id: string, another = false) => {
    if ((await run(() => cancelPayoutNumber(id))) && another) setEditing(true);
  };

  const showForm = canEdit && !pending && (!active || editing);
  /** A shop that may not write sees a number waiting for it only as something to drop. */
  const idle = !canEdit && (pending?.step === "CODE" || pending?.step === "CONFIRM");

  return (
    <section data-slot="payout-settings" aria-labelledby="payout-title" className="flex flex-col gap-5">
      <h2 id="payout-title" className={SECTION_TITLE}>
        {t("title")}
      </h2>
      <p className={NOTE}>{canEdit ? t("hint") : t("readOnly")}</p>
      {notice && !saidBelow ? <PayoutNotice notice={notice} unpaid={!canEdit} /> : null}

      {active ? (
        <div data-slot="payout-active" className="flex flex-wrap items-center justify-between gap-4 border-y border-line py-4">
          <div className="min-w-0">
            <p className="font-medium text-ink">
              {t(`operators.${active.operator}`)} · <span className="font-mono">{unbroken(active.phoneMasked)}</span>
            </p>
            {active.holderName ? <p className="text-[14px] break-words text-ink-2">{active.holderName}</p> : null}
            {active.checkedAt ? <p className="text-[13.5px] text-muted">{t("checkedOn", { date: format.date(active.checkedAt) })}</p> : null}
          </div>
          {canEdit && !pending && !editing ? (
            <Button type="button" variant="outline" className={ACTION} onClick={() => setAsking("change")}>
              {t("change")}
            </Button>
          ) : null}
        </div>
      ) : null}

      {/* Why each blocked number was blocked, whatever waits: the dialog, the email and the notice promise it. */}
      {blockedNumbers.map((blocked) => (
        <p key={`${blocked.decidedAt}-${blocked.phoneMasked}`} className={NOTE}>
          {t("blocked", { number: unbroken(blocked.phoneMasked), reason: blocked.reason })}
        </p>
      ))}
      {!pending && refused && !refused.blocked ? <p className={NOTE}>{t("refused", { number: unbroken(refused.phoneMasked), reason: refused.reason })}</p> : null}

      {idle && pending ? (
        <div data-slot="payout-waiting" className="flex flex-col items-start gap-3">
          <p className="text-[18px] text-ink">{t("pendingNumber", { number: unbroken(pending.phoneMasked) })}</p>
          <Button type="button" variant="outline" className={ACTION} disabled={busy} onClick={() => void drop(pending.id)}>
            {t("drop")}
          </Button>
        </div>
      ) : null}

      {canEdit && pending?.step === "CODE" ? (
        <div data-slot="payout-code" className="flex flex-col items-start gap-4">
          <p className={NOTE}>{t("code.sent", { number: unbroken(pending.phoneMasked) })}</p>
          <CodeBoxes
            id="payout-code"
            label={t("code.label")}
            value={code}
            onChange={(value) => {
              setCode(value);
              setWrong(false);
            }}
            onComplete={(typed) => void verify(pending.id, typed)}
            invalid={wrong}
            disabled={busy}
          />
          <div className="flex flex-wrap gap-2.5">
            <Button type="button" variant="outline" className={ACTION} disabled={busy} onClick={() => void run(() => resendPayoutCode(pending.id))}>
              {t("code.resend")}
            </Button>
            <Button type="button" variant="link" className="h-11 px-0 text-[14.5px]" disabled={busy} onClick={() => void drop(pending.id, true)}>
              {t("code.other")}
            </Button>
          </div>
        </div>
      ) : null}

      {canEdit && pending?.step === "CONFIRM" ? (
        <div data-slot="payout-holder" className="flex flex-col items-start gap-4">
          <p className="text-[18px] break-words text-ink">{t("holder.question", { name: pending.holderName ?? "" })}</p>
          <p className={NOTE}>{t("holder.number", { number: unbroken(pending.phoneMasked) })}</p>
          <div className="flex flex-wrap gap-2.5">
            <Button type="button" variant="ink" className={ACTION} disabled={busy} onClick={() => void answer(pending.id, true)}>
              {t("holder.yes")}
            </Button>
            <Button type="button" variant="outline" className={ACTION} disabled={busy} onClick={() => void answer(pending.id, false)}>
              {t("holder.no")}
            </Button>
          </div>
        </div>
      ) : null}

      {pending?.step === "HOLDER_CHECK" || pending?.step === "REVIEW" ? (
        <div data-slot="payout-waiting" className="flex flex-col items-start gap-3">
          <p className="text-[18px] text-ink">{pending.step === "REVIEW" ? t("review.title") : t("checking.title")}</p>
          <p className={NOTE}>
            {pending.step === "REVIEW"
              ? t("review.description", { number: unbroken(pending.phoneMasked) })
              : holderCheckOpen
                ? t("checking.description", { number: unbroken(pending.phoneMasked) })
                : t("closed.description", { number: unbroken(pending.phoneMasked) })}
          </p>
          <Button type="button" variant="link" className="h-11 px-0 text-[14.5px]" disabled={busy} onClick={() => void drop(pending.id)}>
            {t("drop")}
          </Button>
        </div>
      ) : null}

      {pending?.step === "SCHEDULED" ? (
        <div data-slot="payout-scheduled" className="flex flex-col items-start gap-3">
          <p className="text-[18px] text-ink">{t("scheduled.title", { date: format.dateTime(pending.activeFrom ?? "") })}</p>
          <p className={NOTE}>{!canEdit
              ? t("scheduled.notApproved", { operator: t(`operators.${pending.operator}`), number: unbroken(pending.phoneMasked) })
              : active
                ? t("scheduled.description", { operator: t(`operators.${pending.operator}`), number: unbroken(pending.phoneMasked) })
                : t("scheduled.noneMeanwhile", { operator: t(`operators.${pending.operator}`), number: unbroken(pending.phoneMasked) })}</p>
          <Button type="button" variant="outline" className={ACTION} disabled={busy} onClick={() => setAsking("cancel")}>
            {t("scheduled.cancel")}
          </Button>
        </div>
      ) : null}

      {canEdit && pending && active && pending.step !== "SCHEDULED" ? <p className="text-[13.5px] text-muted">{t("oldStillPaid", { number: unbroken(active.phoneMasked) })}</p> : null}

      {showForm ? (
        <form data-slot="payout-form" className="flex max-w-md flex-col items-start gap-3" onSubmit={submit}>
          <Label htmlFor="payout-phone" className="text-[13px] text-ink-2">
            {t("field")}
          </Label>
          <Input
            id="payout-phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            placeholder={t("placeholder")}
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            className="h-12 text-[16px]"
          />
          {proof.hasPassword ? (
            <div className="w-full">
              <PasswordField id="payout-password" label={t("password.label")} autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
              <p className="mt-2 text-[13.5px] text-muted">{t("password.why")}</p>
            </div>
          ) : (
            <p className="text-[13.5px] text-muted">{t("password.social", { providers })}</p>
          )}
          <div className="flex flex-wrap gap-2.5">
            <Button type="submit" variant="ink" className={ACTION} disabled={busy || !phone.trim() || (proof.hasPassword && !password)} aria-busy={busy || undefined}>
              {t("send")}
            </Button>
            {editing ? (
              <Button type="button" variant="outline" className={ACTION} onClick={() => setEditing(false)}>
                {t("keep")}
              </Button>
            ) : null}
          </div>
        </form>
      ) : null}

      {error ? (
        <p role="alert" className="text-[14px] text-destructive">
          {error}
        </p>
      ) : null}
      {reauth ? (
        <div data-slot="reauth" className="flex flex-wrap gap-2.5">
          {proof.providers.map((provider) => (
            <Button key={provider} asChild variant="outline" className={ACTION}>
              <a href={socialHref(provider, `${routes.sellerSettings}?tab=payout`)}>{t("password.again", { provider: PROVIDER_LABELS[provider] })}</a>
            </Button>
          ))}
        </div>
      ) : null}

      <AlertOverlay
        open={asking === "change"}
        onOpenChange={(open) => setAsking(open ? "change" : null)}
        title={t("changeAsk.title")}
        description={t("changeAsk.description")}
        cancelLabel={t("keep")}
        confirmLabel={t("changeAsk.confirm")}
        onConfirm={() => {
          setAsking(null);
          setEditing(true);
          setError(null);
        }}
      />
      <AlertOverlay
        open={asking === "cancel"}
        onOpenChange={(open) => setAsking(open ? "cancel" : null)}
        title={t("cancelAsk.title")}
        description={!canEdit ? t("cancelAsk.notApproved") : active ? t("cancelAsk.description", { number: unbroken(active.phoneMasked) }) : t("cancelAsk.none")}
        cancelLabel={t("cancelAsk.back")}
        confirmLabel={t("scheduled.cancel")}
        destructive
        onConfirm={() => {
          setAsking(null);
          if (pending) void drop(pending.id);
        }}
      />
    </section>
  );
}
