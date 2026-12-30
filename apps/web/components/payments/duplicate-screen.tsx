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

/**
 * A payment refused as a probable duplicate (story 08-11; no board draws it): wait, try again,
 * this number can no longer pay, or the order is over. What is offered is the API's `duplicate`, read
 * on arrival, when the page is shown again and at 0:00; the count enables nothing by itself, and the
 * server's render (`readAt` null) offers no « Payer quand même ». One tree for the four, so the
 * buttons they share stay the same elements and keep the focus.
 */
export function DuplicateScreen({ order, payment, readAt, onRead, onAsked }: { order: Pick<Order, "ref" | "totalXaf" | "handover" | "holdExpiresAt">; payment: Payment; readAt: number | null; onRead: () => Promise<boolean>; onAsked: (payment: Payment, askedAt: number) => void }) {
  const t = useTranslations("orders.payment");
  const format = useFormat();
  const duplicate = payment.duplicate;
  const step = duplicate?.step ?? "ENDED";
  const other = duplicate?.other ?? null;
  const given = duplicate?.step === "WAIT" && readAt !== null ? duplicate.secondsLeft : null;
  const left = useSecondsUntil(given === null ? null : (readAt as number) + given * 1000);
  const seconds = given === null || left === null ? null : Math.min(left, given);

  const live = duplicate !== null;
  const read = useRef(onRead);
  useEffect(() => {
    read.current = onRead;
  });
  useEffect(() => {
    if (!live) return;
    void read.current();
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
  // At 0:00 without READY: ask until the API says.
  useReadEvery(seconds === 0, PAYMENT_POLL_MS, onRead);
  // The other order's payment may end meanwhile.
  useReadEvery(other?.state === "OPEN", PAYMENT_SLOW_POLL_MS, onRead, false);
  // Left open past the end of the reservation: read on until the API says the order is over. The
  // phone's clock only says when to ask.
  const held = useSecondsUntil(live && step !== "WAIT" ? Date.parse(order.holdExpiresAt) : null);
  useReadEvery(held === 0, PAYMENT_SLOW_POLL_MS, onRead);

  const values = { amount: format.price(payment.amountXaf), number: unbroken(payment.msisdn), time: doualaTime(order.holdExpiresAt, format.locale), ref: other?.orderRef ?? "", b: bold };
  const otherOpen = other?.state === "OPEN";
  const [title, first, second] =
    step === "WAIT"
      ? [t("duplicate.title"), otherOpen ? t.rich("duplicate.waitOther", values) : t.rich("duplicate.wait", values), t("duplicate.orOther")]
      : step === "READY"
        ? [t("duplicate.readyTitle"), t.rich("duplicate.ready", values), null]
        : step === "CLOSED"
          ? [t("duplicate.closedTitle"), t.rich("duplicate.closed", values), duplicate?.canPayOther ? t("duplicate.closedOther", { time: values.time }) : t("duplicate.closedOver", { time: values.time })]
          : [t("duplicate.endedTitle"), t("duplicate.ended"), null];
  const another = step === "WAIT" || step === "READY" || (step === "CLOSED" && duplicate?.canPayOther === true);

  return (
    <div data-slot="duplicate" data-step={step}>
      <h1 className={titleClass}>{title}</h1>
      <p className={textClass}>{first}</p>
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
