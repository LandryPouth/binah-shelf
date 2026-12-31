"use client";

import type { Order, Payment } from "@binah/openapi-client";
import { Button } from "@binah/ui/components/button";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { bold } from "@/components/payments/confirm-payment";
import { PayOrder } from "@/components/payments/pay-order";
import { Clock, textClass, titleClass } from "@/components/payments/payment-parts";
import { useSecondsUntil } from "@/components/payments/use-seconds-until";
import { Link } from "@/i18n/navigation";
import { useFormat } from "@/lib/format";
import { routes } from "@/lib/navigation";
import { doualaTime } from "@/lib/orders";
import { PAYMENT_POLL_MS, PAYMENT_SLOW_POLL_MS, paymentHref, unbroken } from "@/lib/payments";

/** Reads now, then every `every` ms after each answer, while `active`; `read` answering false ends it. */
function useReadEvery(active: boolean, every: number, read: () => Promise<boolean>, now = true) {
  const latest = useRef(read);
  useEffect(() => {
    latest.current = read;
  });
  useEffect(() => {
    if (!active) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const again = async () => {
      if ((await latest.current()) && !stopped) timer = setTimeout(() => void again(), every);
    };
    if (now) void again();
    else timer = setTimeout(() => void again(), every);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [active, every, now]);
}

const STEPS = ["WAIT", "READY", "CLOSED"];

/**
 * A payment refused as a probable duplicate (story 08-11; no board draws it): wait, try again,
 * this number can no longer pay, or the order is over. What is offered is the API's `duplicate`, read
 * on arrival (until one read succeeds), when the page is shown again and at 0:00; the count enables
 * nothing by itself, and the server's render (`readAt` null) offers no « Payer quand même ». The order
 * is over only when the API says so: with nothing it can read of the wait, the page promises none.
 * One tree for all, so the buttons they share stay the same elements and keep the focus.
 */
export function DuplicateScreen({ order, payment, readAt, onRead, onAsked }: { order: Pick<Order, "ref" | "totalXaf" | "handover" | "holdExpiresAt">; payment: Payment; readAt: number | null; onRead: (said?: boolean) => Promise<boolean>; onAsked: (payment: Payment, askedAt: number) => void }) {
  const t = useTranslations("orders.payment");
  const format = useFormat();
  const duplicate = payment.orderEnded ? null : payment.duplicate;
  const step = payment.orderEnded ? "ENDED" : duplicate && STEPS.includes(duplicate.step) ? duplicate.step : "UNSAID";
  const other = duplicate?.other ?? null;
  const given = duplicate?.step === "WAIT" && readAt !== null ? duplicate.secondsLeft : null;
  const left = useSecondsUntil(given === null ? null : (readAt as number) + given * 1000);
  const seconds = given === null || left === null ? null : Math.min(left, given);

  const live = !payment.orderEnded;
  const read = useRef(onRead);
  useEffect(() => {
    read.current = onRead;
  });
  useEffect(() => {
    if (!live) return;
    const back = () => {
      if (document.visibilityState === "visible") void read.current();
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("pageshow", back);
    return () => {
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("pageshow", back);
    };
  }, [live]);
  // The server's render holds nothing to count: read until one succeeds.
  useReadEvery(live && readAt === null, PAYMENT_POLL_MS, onRead);
  // At 0:00 without READY: ask until the API says.
  useReadEvery(seconds === 0, PAYMENT_POLL_MS, onRead);
  // The other order's payment may end meanwhile.
  useReadEvery(other?.state === "OPEN", PAYMENT_SLOW_POLL_MS, onRead, false);
  // Left open past the end of the reservation: read on until the API says the order is over. Counted
  // from the API's seconds, so a phone set to another time asks in time; its date only without them.
  const holdLeft = duplicate?.holdSecondsLeft;
  const held = useSecondsUntil(!live || readAt === null || step === "WAIT" ? null : typeof holdLeft === "number" ? readAt + holdLeft * 1000 : Date.parse(order.holdExpiresAt));
  useReadEvery(held === 0, PAYMENT_SLOW_POLL_MS, onRead);
  // This number's time ends with its operator's minimum, before the reservation does: « Payer quand même » ends then, so read.
  const askLeft = duplicate?.askSecondsLeft;
  const askable = useSecondsUntil(readAt === null || typeof askLeft !== "number" ? null : readAt + askLeft * 1000);
  useReadEvery(step === "READY" && askable === 0, PAYMENT_POLL_MS, onRead);
  // Under Orange's minimum, another number can only be an MTN one. A server's render holds 0 or nothing.
  const orangeLeft = duplicate?.orangeSecondsLeft;
  const orange = useSecondsUntil(readAt === null || typeof orangeLeft !== "number" ? null : readAt + orangeLeft * 1000);
  const network = orangeLeft === 0 || orange === 0 ? "mtn" : "any";

  const values = { amount: format.price(payment.amountXaf), number: unbroken(payment.msisdn), time: doualaTime(order.holdExpiresAt, format.locale), ref: other?.orderRef ?? "", b: bold };
  const otherOpen = other?.state === "OPEN";
  // Another order's request still open may be refused, and the number work again: nothing is said for good, until its time is over.
  const pending = otherOpen && askLeft !== 0 && askable !== 0;
  // Another order's request is the same one: this order's total, whatever this order last asked.
  const same = { ...values, amount: format.price(order.totalXaf) };
  // Another order's request the words below do not name yet: said, so none of them reads as being about it.
  const aside = !other || (step === "WAIT" && otherOpen) ? null : otherOpen ? t.rich("duplicate.alsoOpen", same) : t.rich("duplicate.alsoReceived", same);
  const [title, first, second] =
    step === "WAIT"
      ? [t("duplicate.title"), otherOpen ? t.rich("duplicate.waitOther", same) : t.rich("duplicate.wait", values), t("duplicate.orOther", { network })]
      : step === "READY"
        ? [t("duplicate.readyTitle"), t.rich("duplicate.ready", values), network === "mtn" ? t("duplicate.orOther", { network }) : null]
        : step === "CLOSED"
          ? [
              pending ? t("duplicate.closedPendingTitle") : t("duplicate.closedTitle"),
              pending ? t.rich("duplicate.closedPending", values) : t.rich("duplicate.closed", values),
              duplicate?.canPayOther ? t("duplicate.closedOther", { time: values.time, network }) : t("duplicate.closedOver", { time: values.time }),
            ]
          : step === "ENDED"
            ? [t("duplicate.endedTitle"), t("duplicate.ended"), null]
            : [t("duplicate.title"), t("duplicate.unsaid"), null];
  const another = step === "CLOSED" ? duplicate?.canPayOther === true : step !== "ENDED";

  return (
    <div data-slot="duplicate" data-step={step}>
      <h1 className={titleClass}>{title}</h1>
      <p className={textClass}>{first}</p>
      {aside ? <p className={textClass}>{aside}</p> : null}
      {second ? <p className={textClass}>{second}</p> : null}
      {seconds === null ? null : <Clock slot="duplicate-countdown" seconds={seconds} hint={t("duplicate.left")} />}
      <div className="mt-6.5 flex flex-wrap gap-3">
        {step !== "READY" && otherOpen ? (
          <Button key="follow" asChild variant="default" className="h-11.5 px-5.5">
            <Link href={paymentHref(other.orderRef)}>{t("duplicate.follow")}</Link>
          </Button>
        ) : null}
        {another ? (
          <PayOrder key="pay" order={order} payment={payment} label={t("duplicate.other")} another anyway={step === "READY" && readAt !== null ? { other } : null} onAsked={onAsked} onRead={onRead} />
        ) : null}
        <Button key="back" asChild variant="outline" className="h-11.5 px-5.5">
          <Link href={`${routes.orders}/${order.ref}`}>{t("backToOrder")}</Link>
        </Button>
      </div>
    </div>
  );
}
