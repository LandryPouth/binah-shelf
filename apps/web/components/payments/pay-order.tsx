"use client";

import type { Order, Payment } from "@binah/openapi-client";
import { formatCameroonPhone, operatorOf } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { Checkbox } from "@binah/ui/components/checkbox";
import { Label } from "@binah/ui/components/label";
import { Overlay } from "@binah/ui/components/overlay";
import { RadioGroup, RadioGroupItem } from "@binah/ui/components/radio-group";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/auth/fields";
import { Link, useRouter } from "@/i18n/navigation";
import { useFormat } from "@/lib/format";
import { useTrackLoading } from "@/lib/loading";
import { payingNumber, paymentAfterLostAnswer, paymentHref, payOrder, unbroken } from "@/lib/payments";

type Operator = Payment["operator"];

const now = () => Date.now();

/**
 * « Payer 14 000 F » on an order awaiting payment (story 08-01): opens « Payer avec » (board
 * Checkout-payer-mobile: a drawer on a phone, a dialog on desktop) with the operator and the paying
 * number, prefilled from the order's. The amount shown is the order's total as the API gives it, and
 * is never sent. Once asked, `onAsked` (the payment's page), or that page opens. A payment already
 * under way is followed, never asked again. A lost answer is looked up before anything is said.
 * Story 08-02: a number known to be MTN's or Orange's says the operator; Orange asks that the box be
 * ticked first, unticked again when the operator or the number changes. `onAsked` also gets when the
 * answer was asked for: the code's time counts from there, never from a late answer.
 */
export function PayOrder({ order, payment = null, label, onAsked }: { order: Pick<Order, "ref" | "totalXaf" | "handover">; payment?: Payment | null; label?: string; onAsked?: (payment: Payment, askedAt: number) => void }) {
  const t = useTranslations("orders.payment");
  const tOrders = useTranslations("orders");
  const tStates = useTranslations("states");
  const format = useFormat();
  const router = useRouter();
  const trackLoading = useTrackLoading();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [number, setNumber] = useState(() => formatCameroonPhone(payment ? `+237${payment.msisdn}` : (order.handover?.recipientPhone ?? "")));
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

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || unaccepted) return;
    setProblem(!msisdn);
    if (!msisdn) return;
    setBusy(true);
    let askedAt = now();
    const answer = await trackLoading(payOrder(order.ref, { operator: selected, msisdn, ...(selected === "ORANGE" ? { consent } : {}) }));
    const lost = !answer.ok && answer.error === "failed";
    if (lost) askedAt = now();
    const asked = answer.ok ? answer.payment : lost ? await trackLoading(paymentAfterLostAnswer(order.ref, payment !== null)) : null;
    if (asked) {
      if (!onAsked) return router.push(paymentHref(order.ref));
      setBusy(false);
      setOpen(false);
      return onAsked(asked, askedAt);
    }
    setBusy(false);
    if (answer.ok) return;
    if (answer.error === "rateLimited") return toast.error(tStates("rateLimited"));
    if (answer.error === "numberLimited") return toast.error(t("numberLimited"));
    if (answer.error === "failed") return toast.error(t("unsure"));
    if (answer.error === "refused") toast.error(tOrders.has(`refused.${answer.code}`) ? tOrders(`refused.${answer.code}`) : t("failed"));
    // Signed out, or no longer payable: the page shows where it stands now.
    setOpen(false);
    router.refresh();
  }

  const operators = [
    { value: "MTN", mark: "MoMo", name: t("operators.MTN"), hint: t("mtnHint") },
    { value: "ORANGE", mark: "OM", name: t("operators.ORANGE"), hint: t("orangeHint") },
  ] as const;
  return (
    <>
      <Button type="button" variant="default" className="h-11.5 px-5.5" onClick={() => setOpen(true)}>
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
          {selected === "ORANGE" ? (
            <div data-slot="orange-consent" className="mt-5">
              <p className="text-[14px] text-ink-2">{t("orangeNotice")}</p>
              <Label htmlFor={`${id}-consent`} className="mt-3 flex cursor-pointer items-start gap-3 py-2 font-normal">
                <Checkbox id={`${id}-consent`} checked={consent} onCheckedChange={(checked) => setConsent(checked === true)} className="mt-0.5 size-5" />
                <span className="text-[14px] leading-[1.45] text-ink">{msisdn ? t("consentNumber", { number: unbroken(msisdn) }) : t("consent")}</span>
              </Label>
              {missed && !consent ? (
                <p role="alert" ref={alert} className="mt-1 text-[13px] text-destructive">
                  {tOrders("refused.PAYMENT_CONSENT_REQUIRED")}
                </p>
              ) : null}
            </div>
          ) : null}
        </form>
      </Overlay>
    </>
  );
}
