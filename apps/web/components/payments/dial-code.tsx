"use client";

import type { Order, Payment } from "@binah/openapi-client";
import { formatCameroonPhone } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { ScrollArea } from "@binah/ui/components/scroll-area";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { CheckAgain, Clock, Steps, type StepState, textClass, titleClass } from "@/components/payments/payment-parts";
import { useFormat } from "@/lib/format";
import { doualaTime } from "@/lib/orders";

/** The `tel:` link of a code the API checked (digits, `*`, `#`): `#` would read as a fragment. */
const dialHref = (code: string) => `tel:${code.replaceAll("#", "%23")}`;

const unchanging = () => () => {};
/** An iPhone does not dial a link holding `*` or `#`. The server's render says no: nobody knows the phone there. */
const useAndroid = () => useSyncExternalStore(unchanging, () => /Android/i.test(navigator.userAgent), () => false);

/** Seconds left until `deadline`, ticking; null without one. */
function useSecondsUntil(deadline: number | null): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (deadline === null) return;
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [deadline]);
  return deadline === null ? null : Math.max(0, Math.ceil((deadline - now) / 1000));
}

/**
 * The four screens of an Orange payment awaiting its payer (story 08-02; no board draws them): the
 * code is being asked, dial it, the time is over, no usable code. `readAt` is when the browser asked
 * for this answer, null while it is the server's render: that one may be minutes old (a page opened
 * again from history), so it holds no code and, when a code is open, only says it is being read. The countdown runs on the seconds the
 * API gave, whatever the phone's clock says; at its end the code goes without waiting for the API.
 */
export function DialScreen({ order, payment, readAt, onRead }: { order: Pick<Order, "ref" | "holdExpiresAt">; payment: Payment; readAt: number | null; onRead: () => Promise<void> }) {
  const t = useTranslations("orders.payment.dial");
  const format = useFormat();
  const dial = payment.dial;
  const given = dial?.step === "OPEN" && readAt !== null ? dial.secondsLeft : null;
  const left = useSecondsUntil(given === null ? null : (readAt as number) + given * 1000);
  // `READING`: a code is open and not read yet. Never « we are asking » for a code that is there.
  const step = !dial ? "ASKING" : dial.step !== "OPEN" ? dial.step : given === null ? "READING" : left === 0 ? "OVER" : "OPEN";
  const number = formatCameroonPhone(`+237${payment.msisdn}`);
  const amount = format.price(payment.amountXaf);
  const time = doualaTime(order.holdExpiresAt, format.locale);

  if (step === "OPEN" && dial?.code) return <Open code={dial.code} number={number} amount={amount} seconds={Math.min(left as number, given as number)} />;
  const screen = step === "OPEN" ? "READING" : step;
  const words =
    screen === "OVER"
      ? { title: t("over.title"), text: t("over.text", { time }) }
      : screen === "NONE"
        ? { title: t("none.title"), text: t("none.text", { amount, number, time }) }
        : screen === "READING"
          ? { title: t("reading.title"), text: t("reading.text") }
          : { title: t("asking.title"), text: t("asking.text", { number }) };
  return (
    <div data-slot="dial" data-step={screen}>
      <h1 className={titleClass}>{words.title}</h1>
      <p className={textClass}>{words.text}</p>
      {screen === "OVER" || screen === "NONE" ? <CheckAgain orderRef={order.ref} onRead={onRead} /> : null}
    </div>
  );
}

function Open({ code, number, amount, seconds }: { code: string; number: string; amount: string; seconds: number }) {
  const t = useTranslations("orders.payment");
  const shown = useRef<HTMLParagraphElement>(null);
  const android = useAndroid();

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      toast.success(t("dial.open.copied"));
    } catch {
      // No clipboard here: the code is selected, to be copied by hand.
      if (shown.current) window.getSelection()?.selectAllChildren(shown.current);
    }
  }

  const operator = t("operators.ORANGE");
  const steps: Array<{ key: string; state: StepState; label: string; hint?: string }> = [
    { key: "received", state: "done", label: t("dial.steps.received") },
    { key: "code", state: "current", label: t("steps.code"), hint: t("steps.codeHint") },
    { key: "confirmed", state: "upcoming", label: t("steps.confirmed", { operator }) },
  ];
  return (
    <div data-slot="dial" data-step="OPEN">
      <h1 className={titleClass}>{t("dial.open.title")}</h1>
      <p className={textClass}>{t("dial.open.text", { number })}</p>
      {/* One line, never cut in two (misread, then misdialled): smaller when long, then it scrolls. */}
      <ScrollArea orientation="horizontal" type="auto" className="mt-6.5 max-w-[520px] rounded-field bg-mist">
        <p ref={shown} data-slot="dial-code" className={cn("px-4 py-5 text-center font-mono leading-tight whitespace-nowrap text-ink select-all", code.length > 16 ? "text-[22px] desktop:text-[32px]" : "text-[32px] desktop:text-[48px]")}>
          {code}
        </p>
      </ScrollArea>
      <p className="mt-3 max-w-[520px] text-center font-mono text-[18px] text-ink">{amount}</p>
      <div className="mt-4 flex max-w-[520px] flex-wrap justify-center gap-3">
        {android ? (
          <Button asChild variant="default" className="h-11.5 px-7">
            <a href={dialHref(code)}>{t("dial.open.call")}</a>
          </Button>
        ) : null}
        <Button type="button" variant="outline" className="h-11.5 px-5.5" onClick={() => void copy()}>
          {t("dial.open.copy")}
        </Button>
      </div>
      {android ? <p className="mt-3 max-w-[520px] text-[14px] text-muted">{t("dial.open.callFrom", { number })}</p> : null}
      <Clock slot="dial-countdown" seconds={seconds} hint={t("dial.open.left")} />
      <p className="mt-4 max-w-[520px] text-[14px] text-muted">{t("dial.open.amount", { amount })}</p>
      <Steps steps={steps} label={t("steps.label")} className="mt-8 max-w-[480px]" />
    </div>
  );
}
