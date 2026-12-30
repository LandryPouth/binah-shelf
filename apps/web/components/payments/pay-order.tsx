"use client";

import type { Order, Payment } from "@binah/openapi-client";
import { formatCameroonPhone, operatorOf } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { Label } from "@binah/ui/components/label";
import { Overlay } from "@binah/ui/components/overlay";
import { RadioGroup, RadioGroupItem } from "@binah/ui/components/radio-group";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { type FormEvent, useId, useState } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/auth/fields";
import { Link, useRouter } from "@/i18n/navigation";
import { useFormat } from "@/lib/format";
import { useTrackLoading } from "@/lib/loading";
import { payingNumber, paymentAfterLostAnswer, paymentHref, payOrder } from "@/lib/payments";

/**
 * « Payer 14 000 F » on an order awaiting payment (story 08-01): opens « Payer avec » (board
 * Checkout-payer-mobile: a drawer on a phone, a dialog on desktop) with the operator (MTN; Orange
 * comes with 08-02) and the paying number, prefilled from the order's. The amount shown is the
 * order's total as the API gives it, and is never sent. Once asked, `onAsked` (the payment's page),
 * or that page opens. A payment already under way is followed, never asked again. A lost answer is
 * looked up before anything is said: the phone may be ringing. A number known to be Orange's is not
 * proposed, and is refused under the field.
 */
export function PayOrder({ order, payment = null, label, onAsked }: { order: Pick<Order, "ref" | "totalXaf" | "handover">; payment?: Payment | null; label?: string; onAsked?: (payment: Payment) => void }) {
  const t = useTranslations("orders.payment");
  const tOrders = useTranslations("orders");
  const tStates = useTranslations("states");
  const format = useFormat();
  const router = useRouter();
  const trackLoading = useTrackLoading();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [number, setNumber] = useState(() => {
    const known = payment ? `+237${payment.msisdn}` : (order.handover?.recipientPhone ?? "");
    return operatorOf(known.slice(4)) === "ORANGE" ? "" : formatCameroonPhone(known);
  });
  const [problem, setProblem] = useState<"invalid" | "orange" | null>(null);
  const [busy, setBusy] = useState(false);
  const pay = t("pay", { total: format.price(order.totalXaf) });

  if (payment && payment.state !== "FAILED")
    return (
      <Button asChild variant="default" className="h-11.5 px-5.5">
        <Link href={paymentHref(order.ref)}>{t("follow")}</Link>
      </Button>
    );

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const msisdn = payingNumber(number);
    const wrong = !msisdn ? "invalid" : operatorOf(msisdn) === "ORANGE" ? "orange" : null;
    setProblem(wrong);
    if (!msisdn || wrong) return;
    setBusy(true);
    const answer = await trackLoading(payOrder(order.ref, msisdn));
    const lost = !answer.ok && answer.error === "failed";
    const asked = answer.ok ? answer.payment : lost ? await trackLoading(paymentAfterLostAnswer(order.ref, payment !== null)) : null;
    if (asked) {
      if (!onAsked) return router.push(paymentHref(order.ref));
      setBusy(false);
      setOpen(false);
      return onAsked(asked);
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
    { value: "MTN", mark: "MoMo", name: t("operators.MTN"), hint: t("mtnHint"), disabled: false },
    { value: "ORANGE", mark: "OM", name: t("operators.ORANGE"), hint: t("soon"), disabled: true },
  ];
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
          <Button type="submit" form={`${id}-form`} variant="default" className="h-12.5 w-full" disabled={busy}>
            {pay}
          </Button>
        }
      >
        <form id={`${id}-form`} noValidate onSubmit={(event) => void submit(event)} data-slot="pay-order">
          <RadioGroup defaultValue="MTN" aria-label={t("method")} className="gap-0 border-t border-line">
            {operators.map((operator) => (
              <Label
                key={operator.value}
                htmlFor={`${id}-${operator.value}`}
                className={cn("grid grid-cols-[20px_52px_minmax(0,1fr)] items-center gap-3.5 border-b border-line py-4 font-normal", operator.disabled ? "opacity-60" : "cursor-pointer")}
              >
                <RadioGroupItem id={`${id}-${operator.value}`} value={operator.value} disabled={operator.disabled} />
                <span aria-hidden="true" className="flex h-8.5 items-center justify-center rounded-field bg-ink text-[12.5px] font-semibold text-paper">
                  {operator.mark}
                </span>
                <span className="min-w-0">
                  <span className="block text-[15.5px] font-semibold text-ink">{operator.name}</span>
                  <span className="block text-[13px] text-muted">{operator.hint}</span>
                </span>
              </Label>
            ))}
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
              invalid={problem !== null}
              describedBy={`${id}-error`}
              onChange={(event) => {
                setNumber(event.target.value);
                setProblem(null);
              }}
            >
              {problem ? (
                <p id={`${id}-error`} role="alert" className="mt-1.5 text-[13px] text-destructive">
                  {problem === "orange" ? t("numberOrange") : t("numberInvalid")}
                </p>
              ) : null}
            </TextField>
          </div>
        </form>
      </Overlay>
    </>
  );
}
