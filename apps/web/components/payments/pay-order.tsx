"use client";

import type { Order, Payment } from "@binah/openapi-client";
import { formatCameroonPhone, operatorOf } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { Label } from "@binah/ui/components/label";
import { Overlay } from "@binah/ui/components/overlay";
import { RadioGroup, RadioGroupItem } from "@binah/ui/components/radio-group";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/auth/fields";
import { type ConfirmAsk, ConfirmPayment, type HeldAsk, HeldPayment } from "@/components/payments/confirm-payment";
import { OrangeConsent } from "@/components/payments/orange-consent";
import { Link, useRouter } from "@/i18n/navigation";
import { useFormat } from "@/lib/format";
import { useTrackLoading } from "@/lib/loading";
import { type DuplicateRefusal, type OtherRequest, type PayBy, payingNumber, paymentAfterLostAnswer, paymentHref, payOrder } from "@/lib/payments";

type Operator = Payment["operator"];

const now = () => Date.now();

/** The other order's request as one string: what « Payer quand même »'s overlay names. */
const named = (other: OtherRequest | null) => `${other?.orderRef ?? ""} ${other?.state ?? ""}`;

/**
 * « Payer 14 000 F » on an order awaiting payment (story 08-01): opens « Payer avec » (board
 * Checkout-payer-mobile: a drawer on a phone, a dialog on desktop) with the operator and the paying
 * number, prefilled from the order's. The amount shown is the order's total as the API gives it, and
 * is never sent. Once asked, `onAsked` (the payment's page), or that page opens. A payment already
 * under way is followed, never asked again. A lost answer is looked up before anything is said.
 * Story 08-02: a number known to be MTN's or Orange's says the operator; Orange asks that the box be
 * ticked first, unticked again when the operator or the number changes. `onAsked` also gets when the
 * answer was asked for: the code's time counts from there, never from a late answer.
 * Story 08-11: a request identical to an earlier one is not sent. For this order's own refusal the
 * payment page says it (`onRead` reads it again there); for another order's, an overlay does, once
 * the sheet is closed. A 409 is never answered by silence: a failed read after it is said, and a
 * « Payer quand même » whose named order changed asks again with the new words. `another`: « Payer avec un autre numéro », the sheet's number empty. `anyway`:
 * « Payer quand même », with the other order to name if there is one; null when it is not offered.
 */
export function PayOrder({
  order,
  payment = null,
  label,
  onAsked,
  onRead,
  another = false,
  anyway = null,
}: {
  order: Pick<Order, "ref" | "totalXaf" | "handover" | "holdExpiresAt">;
  payment?: Payment | null;
  label?: string;
  onAsked?: (payment: Payment, askedAt: number) => void;
  /** Reads the page's payment again; `said`: a read that fails is told to the reader. */
  onRead?: (said?: boolean) => Promise<unknown>;
  another?: boolean;
  anyway?: { other: OtherRequest | null } | null;
}) {
  const t = useTranslations("orders.payment");
  const tOrders = useTranslations("orders");
  const tStates = useTranslations("states");
  const format = useFormat();
  const router = useRouter();
  const trackLoading = useTrackLoading();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [number, setNumber] = useState(() => (another ? "" : formatCameroonPhone(payment ? `+237${payment.msisdn}` : (order.handover?.recipientPhone ?? ""))));
  // Set when the sheet must open on its empty number, ready to be typed.
  const [typeAnew, setTypeAnew] = useState(false);
  // « Payer avec un autre numéro » of an overlay: the sheet opens once that overlay is closed and gave the focus back.
  const [reopening, setReopening] = useState(false);
  // The overlay of story 08-11 to show (`asking`), shown once the sheet is closed (`ask`), so the focus returns to the page.
  const [asking, setAsking] = useState<ConfirmAsk | HeldAsk | null>(null);
  const [ask, setAsk] = useState<ConfirmAsk | HeldAsk | null>(null);
  // One tick after the other closed: it has put the focus back on the page, where this one returns it.
  useEffect(() => {
    if (!asking || open) return;
    const timer = setTimeout(() => {
      setAsk(asking);
      setAsking(null);
    }, 0);
    return () => clearTimeout(timer);
  }, [asking, open]);
  useEffect(() => {
    if (!reopening || ask) return;
    const timer = setTimeout(() => {
      setReopening(false);
      setOpen(true);
    }, 0);
    return () => clearTimeout(timer);
  }, [reopening, ask]);
  useEffect(() => {
    if (!open || !typeAnew) return;
    // Once the sheet is there and has put the focus on its first control.
    const timer = setTimeout(() => document.getElementById(`${id}-number`)?.focus(), 0);
    return () => clearTimeout(timer);
  }, [open, typeAnew, id]);
  // « Payer quand même »'s overlay closes when the page no longer offers it, or what it names changed.
  if (ask?.kind === "confirm" && ask.here && (!anyway || named(anyway.other) !== named(ask.other))) setAsk(null);
  // The radio's choice, read only while the number says no operator.
  const [chosen, setChosen] = useState<Operator>(payment?.operator ?? "MTN");
  const [consent, setConsent] = useState(false);
  // How many times « Payer » was tried without the box, since the number last changed.
  const [missed, setMissed] = useState(0);
  const alert = useRef<HTMLParagraphElement>(null);
  // Once per try: a later render must not pull the form back from the field being typed in.
  useEffect(() => {
    if (missed) alert.current?.scrollIntoView?.({ block: "nearest" });
  }, [missed]);
  const [problem, setProblem] = useState(false);
  const [busy, setBusy] = useState(false);
  const msisdn = payingNumber(number);
  const known = msisdn ? operatorOf(msisdn) : null;
  const selected = known ?? chosen;
  const unaccepted = selected === "ORANGE" && !consent;
  const pay = t("pay", { total: format.price(order.totalXaf) });

  if (payment && payment.state !== "FAILED")
    return (
      <Button asChild variant="default" className="h-11.5 px-5.5">
        <Link href={paymentHref(order.ref)}>{t("follow")}</Link>
      </Button>
    );

  // What is missing is said under the box, scrolled into view and ready for the keyboard.
  const toConsent = () => {
    setMissed((tries) => tries + 1);
    document.getElementById(`${id}-consent`)?.focus();
  };

  /** The sheet and « Payer quand même » answer the same way. */
  async function send(by: PayBy) {
    setBusy(true);
    let askedAt = now();
    const answer = await trackLoading(payOrder(order.ref, by));
    const lost = !answer.ok && answer.error === "failed";
    if (lost) askedAt = now();
    const asked = answer.ok ? answer.payment : lost ? await trackLoading(paymentAfterLostAnswer(order.ref, payment !== null)) : null;
    if (asked) {
      // The answer was lost and the payment now holds a wait: it may be this very call's.
      if (lost && asked.duplicate) toast.error(t("unsure"));
      if (!onAsked) return router.push(paymentHref(order.ref));
      setBusy(false);
      setOpen(false);
      // A code's time counts from before the request; a wait's from the answer that gave its seconds.
      return onAsked(asked, asked.duplicate ? now() : askedAt);
    }
    if (!answer.ok && answer.error === "refused" && answer.duplicate) return held(by, answer.code, answer.duplicate);
    setBusy(false);
    if (answer.ok) return;
    if (answer.error === "rateLimited") return toast.error(tStates("rateLimited"));
    if (answer.error === "numberLimited") return toast.error(t("numberLimited"));
    if (answer.error === "failed") return toast.error(t("unsure"));
    if (answer.error === "refused") toast.error(tOrders.has(`refused.${answer.code}`) ? tOrders(`refused.${answer.code}`) : t("failed"));
    // Signed out, or no longer payable: the page shows where it stands now.
    setOpen(false);
    router.refresh();
    await onRead?.();
  }

  /** A 409 of a request identical to an earlier one (story 08-11): this order's page says it, or an overlay names the other order. */
  async function held(by: PayBy, code: string, { here, secondsLeft, other, payableAfterWait, orangeSecondsLeft }: DuplicateRefusal) {
    // Asked again with what is found now; the yes and the other order are added when confirmed.
    const { confirmDuplicate, confirmOther, ...first } = by;
    if (here || !other) {
      if (!onAsked) return router.push(paymentHref(order.ref));
      await onRead?.(true);
      setBusy(false);
      setOpen(false);
      // « Payer quand même » answered because what it named changed: the same question, with the new words.
      if (code === "PAYMENT_DUPLICATE_CONFIRM" && confirmDuplicate && named(other) !== named(confirmOther ?? null))
        setAsking({ kind: "confirm", by: { operator: first.operator, msisdn: first.msisdn }, amountXaf: order.totalXaf, other, here: true });
      return;
    }
    setBusy(false);
    setOpen(false);
    if (code === "PAYMENT_DUPLICATE_WAIT")
      return setAsking({ kind: "held", msisdn: by.msisdn, amountXaf: order.totalXaf, other, secondsLeft: secondsLeft ?? 0, payableAfterWait, holdExpiresAt: order.holdExpiresAt, orangeUntil: orangeSecondsLeft === null ? null : now() + orangeSecondsLeft * 1000 });
    setAsking({ kind: "confirm", by: first, amountXaf: order.totalXaf, other, here: false });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || unaccepted) return;
    setProblem(!msisdn);
    if (!msisdn) return;
    await send({ operator: selected, msisdn, ...(selected === "ORANGE" ? { consent } : {}) });
  }

  // Ignored while an answer is awaited, never disabled: the overlay gives this button the focus back.
  const payAnyway = () => {
    if (busy || !anyway || !payment) return;
    // What would be asked now: the order's total.
    setAsk({ kind: "confirm", by: { operator: payment.operator, msisdn: payment.msisdn }, amountXaf: order.totalXaf, other: anyway.other, here: true });
  };

  const otherNumber = () => {
    setNumber("");
    setConsent(false);
    setMissed(0);
    setProblem(false);
    setTypeAnew(true);
    setReopening(true);
  };

  const operators = [
    { value: "MTN", mark: "MoMo", name: t("operators.MTN"), hint: t("mtnHint") },
    { value: "ORANGE", mark: "OM", name: t("operators.ORANGE"), hint: t("orangeHint") },
  ] as const;
  return (
    <>
      {anyway && payment ? (
        <Button type="button" variant="default" className="h-11.5 px-5.5 aria-disabled:opacity-60" aria-disabled={busy || undefined} onClick={payAnyway}>
          {t("duplicate.anyway")}
        </Button>
      ) : null}
      <Button
        type="button"
        variant={another ? "outline" : "default"}
        className="h-11.5 px-5.5"
        onClick={() => {
          setTypeAnew(another);
          setOpen(true);
        }}
      >
        {label ?? pay}
      </Button>
      <Overlay
        open={open}
        onOpenChange={setOpen}
        title={t("with")}
        description={t("withText")}
        closeLabel={t("close")}
        footer={
          // A disabled « Payer » takes no pointer event: the tap lands here, and says why it is disabled.
          <div role="presentation" className="w-full" onClick={unaccepted ? toConsent : undefined}>
            <Button type="submit" form={`${id}-form`} variant="default" className="h-12.5 w-full" disabled={busy || unaccepted}>
              {pay}
            </Button>
          </div>
        }
      >
        <form id={`${id}-form`} noValidate onSubmit={(event) => void submit(event)} data-slot="pay-order">
          <RadioGroup
            value={selected}
            onValueChange={(value) => {
              setChosen(value as Operator);
              if (value !== selected) setConsent(false);
            }}
            aria-label={t("method")}
            className="gap-0 border-t border-line"
          >
            {operators.map((operator) => {
              // The other operator's row says nothing of its way: « *126# » is not for an Orange payer.
              const off = known !== null && known !== operator.value;
              return (
                <Label
                  key={operator.value}
                  htmlFor={`${id}-${operator.value}`}
                  className={cn("grid grid-cols-[20px_52px_minmax(0,1fr)] items-center gap-3.5 border-b border-line py-4 font-normal", off ? "opacity-60" : "cursor-pointer")}
                >
                  <RadioGroupItem id={`${id}-${operator.value}`} value={operator.value} disabled={off} />
                  <span aria-hidden="true" className="flex h-8.5 items-center justify-center rounded-field bg-ink text-[12.5px] font-semibold text-paper">
                    {operator.mark}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[15.5px] font-semibold text-ink">{operator.name}</span>
                    {off ? null : <span className="block text-[13px] text-muted">{operator.hint}</span>}
                  </span>
                </Label>
              );
            })}
          </RadioGroup>
          <div className="mt-5">
            <TextField
              id={`${id}-number`}
              label={t("number")}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              maxLength={32}
              value={number}
              invalid={problem}
              describedBy={`${id}-error`}
              onChange={(event) => {
                setNumber(event.target.value);
                setProblem(false);
                setMissed(0);
                // The box names the number: another one is accepted anew.
                if (payingNumber(event.target.value) !== msisdn) setConsent(false);
              }}
              onKeyDown={(event) => {
                // The keyboard's « Aller » submits nothing while « Payer » is disabled.
                if (event.key !== "Enter" || !unaccepted) return;
                event.preventDefault();
                toConsent();
              }}
            >
              {problem ? (
                <p id={`${id}-error`} role="alert" className="mt-1.5 text-[13px] text-destructive">
                  {t("numberInvalid")}
                </p>
              ) : null}
              <p className="mt-1.5 text-[13px] text-muted">{msisdn && !known ? t("operatorChoose") : t("operatorFollows")}</p>
            </TextField>
          </div>
          {selected === "ORANGE" ? <OrangeConsent id={`${id}-consent`} msisdn={msisdn} checked={consent} onCheckedChange={setConsent} missing={missed > 0 && !consent} alertRef={alert} className="mt-5" /> : null}
        </form>
      </Overlay>
      <ConfirmPayment ask={ask?.kind === "confirm" ? ask : null} onClose={() => setAsk(null)} onConfirm={(by) => void send(by)} />
      <HeldPayment ask={ask?.kind === "held" ? ask : null} onClose={() => setAsk(null)} onFollow={(ref) => router.push(paymentHref(ref))} onOtherNumber={otherNumber} />
    </>
  );
}
