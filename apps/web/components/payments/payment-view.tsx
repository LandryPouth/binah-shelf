"use client";

import type { Order, Payment } from "@binah/openapi-client";
import { formatCameroonPhone } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { cn } from "@binah/ui/lib/utils";
import { CheckIcon, ChevronLeftIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PayOrder } from "@/components/payments/pay-order";
import { Link, useRouter } from "@/i18n/navigation";
import { useFormat } from "@/lib/format";
import { routes } from "@/lib/navigation";
import { doualaTime } from "@/lib/orders";
import { fetchPayment, PAYMENT_POLL_FOR_MS, PAYMENT_POLL_MS } from "@/lib/payments";

type StepState = "done" | "current" | "upcoming";

/**
 * `/orders/BNH-…/pay` (story 08-01, boards Paiement and Paiement-mobile): « Confirmez sur votre
 * téléphone » while the operator waits for the reader's code, then « C'est payé ». Everything said
 * is the API's (`GET …/payments/current`, every 3 s): nothing here decides that an order is paid
 * (rule A4). After 3 minutes, or when the API does not know, « Vérification en cours »: the server
 * keeps reading the operator, and the reader is told not to pay twice and when the order ends unless
 * the payment is confirmed. Money received for an order
 * that could no longer be paid is said received and owed back, with no date (story 08-07 sends it).
 */
export function PaymentView({ order, payment: first }: { order: Pick<Order, "ref" | "status" | "mode" | "totalXaf" | "handover" | "holdExpiresAt" | "store">; payment: Payment }) {
  const t = useTranslations("orders.payment");
  const router = useRouter();
  const [payment, setPayment] = useState(first);
  // Each « Réessayer » is a new wait of 3 minutes.
  const [wait, setWait] = useState(0);
  const [overdue, setOverdue] = useState(false);
  const waiting = payment.state === "WAITING_PHONE";

  useEffect(() => {
    if (!waiting) return;
    const until = Date.now() + PAYMENT_POLL_FOR_MS;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const read = async () => {
      const answer = await fetchPayment(order.ref);
      if (stopped) return;
      // A lost answer changes nothing: the next one says.
      if (answer.ok) setPayment(answer.payment);
      if (Date.now() >= until) return setOverdue(true);
      timer = setTimeout(() => void read(), PAYMENT_POLL_MS);
    };
    timer = setTimeout(() => void read(), PAYMENT_POLL_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [waiting, wait, order.ref]);

  async function readAgain() {
    const answer = await fetchPayment(order.ref);
    if (!answer.ok) {
      if (answer.error === "signedOut") return router.refresh();
      toast.error(t("checking.unreadable"));
      return;
    }
    setPayment(answer.payment);
    if (answer.payment.state === "WAITING_PHONE") {
      setOverdue(false);
      setWait((n) => n + 1);
    }
  }

  const shown = waiting && overdue ? "CHECKING" : payment.state;
  return (
    <article data-slot="payment" data-state={shown} className="pb-24">
      <Link href={`${routes.orders}/${order.ref}`} className="inline-flex items-center gap-1 text-[13.5px] text-muted no-underline hover:text-ink">
        <ChevronLeftIcon aria-hidden="true" className="size-4" />
        <OrderRef order={order} />
      </Link>
      <div aria-live="polite" className="mt-6 desktop:mt-10">
        {shown === "PAID" ? (
          <Paid order={order} />
        ) : shown === "FAILED" ? (
          <Failed
            order={order}
            payment={payment}
            onAsked={(next) => {
              setPayment(next);
              setOverdue(false);
              setWait((n) => n + 1);
            }}
          />
        ) : shown === "CHECKING" ? (
          <Checking order={order} ended={payment.orderEnded} onRead={readAgain} />
        ) : shown === "REFUND_DUE" ? (
          <RefundDue order={order} payment={payment} />
        ) : (
          <Waiting order={order} payment={payment} />
        )}
      </div>
    </article>
  );
}

function OrderRef({ order }: { order: Pick<Order, "ref"> }) {
  const t = useTranslations("orders");
  return <>{t("title", { ref: order.ref })}</>;
}

const titleClass = "mt-4.5 font-serif text-[40px] leading-[1.02] text-balance text-ink desktop:text-[56px]";
const textClass = "mt-4 max-w-[520px] text-[16px] text-ink-2 desktop:text-[17px]";

/** The pill above the title (`.status` of the board). */
function Pill({ children, tone }: { children: string; tone: "wait" | "plain" }) {
  return (
    <span
      className={cn(
        "inline-flex min-h-6.5 items-center gap-1.5 rounded-field px-2.5 py-1 text-xs font-semibold before:size-1.75 before:shrink-0 before:rounded-full before:bg-current",
        tone === "wait" ? "bg-accent-soft text-accent-strong" : "bg-mist text-ink-2",
      )}
    >
      {children}
    </span>
  );
}

function Waiting({ order, payment }: { order: Pick<Order, "ref" | "holdExpiresAt" | "store">; payment: Payment }) {
  const t = useTranslations("orders.payment");
  const format = useFormat();
  const operator = t(`operators.${payment.operator}`);
  const amount = format.price(payment.amountXaf);
  const steps: Array<{ key: string; state: StepState; label: string; hint?: string }> = [
    { key: "sent", state: "done", label: t("steps.sent", { operator }) },
    { key: "code", state: "current", label: t("steps.code"), hint: t("steps.codeHint") },
    { key: "confirmed", state: "upcoming", label: t("steps.confirmed", { operator }) },
  ];
  return (
    <div className="grid items-center gap-8 wide:grid-cols-[minmax(0,1fr)_minmax(0,.8fr)] wide:gap-16">
      <div className="min-w-0">
        <Pill tone="wait">{t("waiting.status")}</Pill>
        <h1 className={titleClass}>{t("waiting.title")}</h1>
        <p className={textClass}>
          {t.rich("waiting.text", {
            operator,
            amount,
            number: formatCameroonPhone(`+237${payment.msisdn}`),
            b: (chunks) => <b className="font-mono font-medium whitespace-nowrap text-ink">{chunks}</b>,
          })}
        </p>
        <Steps steps={steps} label={t("steps.label")} className="mt-8 max-w-[480px]" />
        <Countdown until={order.holdExpiresAt} />
        <p className="mt-6 text-[14px] text-muted">{t.rich("waiting.nothing", { code: (chunks) => <span className="font-mono text-ink">{chunks}</span> })}</p>
      </div>
      {/* The board's phone: a drawing of what the operator shows, said by the text beside it. */}
      <div aria-hidden="true">
        <div className="relative mx-auto h-[420px] w-[240px] overflow-hidden rounded-sheet border-[10px] border-ink bg-linear-160 from-sky via-accent to-accent-deep wide:h-[560px] wide:w-[300px]">
          <div className="absolute inset-x-3 top-24 rounded-dialog bg-surface/90 p-4 text-ink wide:inset-x-4 wide:top-40 wide:p-5">
            <p className="text-[12px] font-semibold tracking-[0.06em] text-accent-strong uppercase">{operator}</p>
            <p className="mt-2.5 text-[14px] leading-[1.45]">{t("phone.text", { amount, ref: order.ref })}</p>
            <p className="mt-3 flex h-10 items-center rounded-field bg-surface px-3 font-mono text-[18px] tracking-[0.3em] shadow-line-strong">••••</p>
            <p className="mt-3.5 flex justify-between text-[14px] font-semibold">
              <span>{t("phone.cancel")}</span>
              <span className="text-accent-strong">{t("phone.send")}</span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

/** « 12:41 avant que vos livres soient remis en rayon », from the API's end of the reservation; nothing once it is over. */
function Countdown({ until }: { until: string }) {
  const t = useTranslations("orders.payment");
  // Read after mount only: the server's clock and the browser's would not draw the same second.
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setLeft(Math.max(0, Math.floor((Date.parse(until) - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [until]);
  if (!left) return null;
  const minutes = Math.floor(left / 60);
  const seconds = left % 60;
  return (
    <p data-slot="hold-countdown" className="mt-4.5 flex max-w-[480px] items-baseline gap-3.5 border-t border-line pt-4.5">
      {/* Off for a screen reader's live region: said when read, not every second. */}
      <span role="timer" aria-live="off" aria-label={t("countdown", { minutes, seconds })} className="font-mono text-[44px] leading-none tracking-[-0.03em] text-ink">
        {`${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`}
      </span>
      <span className="text-[13.5px] text-muted">{t("countdownHint")}</span>
    </p>
  );
}

/** `ended`: the order is over while the request may still be on the phone: it must not be confirmed. */
function Checking({ order, ended, onRead }: { order: Pick<Order, "ref" | "holdExpiresAt">; ended: boolean; onRead: () => Promise<void> }) {
  const t = useTranslations("orders.payment");
  const format = useFormat();
  const [busy, setBusy] = useState(false);
  return (
    <div>
      <Pill tone="wait">{t("checking.status")}</Pill>
      <h1 className={titleClass}>{t("checking.title")}</h1>
      <p className={textClass}>{ended ? t("checking.ended") : t("checking.text", { time: doualaTime(order.holdExpiresAt, format.locale) })}</p>
      <div className="mt-6.5 flex flex-wrap gap-3">
        <Button
          type="button"
          variant="ink"
          className="h-11.5 px-5.5"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void onRead().finally(() => setBusy(false));
          }}
        >
          {t("checking.again")}
        </Button>
        <Button asChild variant="outline" className="h-11.5 px-5.5">
          <Link href={`${routes.orders}/${order.ref}`}>{t("backToOrder")}</Link>
        </Button>
      </div>
    </div>
  );
}

function RefundDue({ order, payment }: { order: Pick<Order, "ref">; payment: Payment }) {
  const t = useTranslations("orders.payment");
  const format = useFormat();
  return (
    <div>
      <Pill tone="wait">{t("refundDue.status")}</Pill>
      <h1 className={titleClass}>{t("refundDue.title")}</h1>
      <p className={textClass}>{t("refundDue.text", { amount: format.price(payment.amountXaf) })}</p>
      <Button asChild variant="outline" className="mt-6.5 h-11.5 px-5.5">
        <Link href={`${routes.orders}/${order.ref}`}>{t("backToOrder")}</Link>
      </Button>
    </div>
  );
}

function Failed({ order, payment, onAsked }: { order: Pick<Order, "ref" | "status" | "totalXaf" | "handover">; payment: Payment; onAsked: (payment: Payment) => void }) {
  const t = useTranslations("orders.payment");
  return (
    <div>
      <Pill tone="plain">{t("failure.status")}</Pill>
      <h1 className={titleClass}>{t("failure.title")}</h1>
      <p className={textClass}>{t(`failure.reasons.${payment.failure ?? "UNAVAILABLE"}`)}</p>
      <div className="mt-6.5 flex flex-wrap gap-3">
        {order.status === "PENDING_PAYMENT" && !payment.orderEnded ? <PayOrder order={order} payment={payment} label={t("retry")} onAsked={onAsked} /> : null}
        <Button asChild variant="outline" className="h-11.5 px-5.5">
          <Link href={`${routes.orders}/${order.ref}`}>{t("backToOrder")}</Link>
        </Button>
      </div>
    </div>
  );
}

function Paid({ order }: { order: Pick<Order, "ref" | "mode" | "store"> }) {
  const t = useTranslations("orders.payment");
  const shop = order.store.name;
  const steps: Array<{ key: string; state: StepState; label: string; hint?: string }> = [
    { key: "paid", state: "done", label: t("next.paid") },
    { key: "accepts", state: "upcoming", label: t("next.accepts", { shop }) },
    { key: "code", state: "upcoming", label: t("next.code"), hint: t("next.codeHint") },
    { key: "handover", state: "upcoming", label: order.mode === "CUSTOMER_PICKUP" ? t("next.pickup", { shop }) : t("next.delivery"), hint: t("next.handoverHint") },
  ];
  return (
    <div className="grid gap-10 wide:grid-cols-2 wide:items-start wide:gap-16">
      <div>
        <span aria-hidden="true" className="inline-flex size-16 items-center justify-center rounded-full bg-ok text-surface">
          <CheckIcon className="size-7.5" strokeWidth={2.4} />
        </span>
        <h1 className={titleClass}>
          {t("paid.title")}
          <br />
          {t("paid.shop", { shop })}
        </h1>
        <p className={textClass}>{t.rich("paid.text", { ref: order.ref, code: (chunks) => <span className="font-mono whitespace-nowrap text-ink">{chunks}</span> })}</p>
        <div className="mt-6.5 flex flex-wrap gap-3">
          <Button asChild variant="ink" className="h-11.5 px-5.5">
            <Link href={`${routes.orders}/${order.ref}`}>{t("paid.follow")}</Link>
          </Button>
          <Button asChild variant="outline" className="h-11.5 px-5.5">
            <Link href={routes.search}>{t("paid.search")}</Link>
          </Button>
        </div>
      </div>
      <section aria-labelledby="payment-next">
        <h2 id="payment-next" className="text-xs font-semibold tracking-[0.12em] text-muted uppercase">
          {t("next.title")}
        </h2>
        <Steps steps={steps} className="mt-4" />
      </section>
    </div>
  );
}

/** The board's `.tl`: the same vertical line as the order's timeline (`OrderTimeline`), over the payment's steps. */
function Steps({ steps, label, className }: { steps: Array<{ key: string; state: StepState; label: string; hint?: string }>; label?: string; className?: string }) {
  const t = useTranslations("orderTimeline");
  return (
    <ol aria-label={label} className={className}>
      {steps.map((step, index) => (
        <li key={step.key} data-state={step.state} aria-current={step.state === "current" ? "step" : undefined} className="relative pb-5.5 pl-8.5 last:pb-0">
          {index === steps.length - 1 ? null : <span aria-hidden="true" className={cn("absolute top-5 -bottom-0.5 left-2 w-0.5", step.state === "done" ? "bg-ink" : "bg-line")} />}
          <span
            aria-hidden="true"
            className={cn(
              "absolute top-0.5 left-0 size-4.5 rounded-full",
              step.state === "done" ? "bg-ink" : step.state === "current" ? "bg-accent ring-5 ring-accent-soft motion-safe:animate-pulse" : "bg-surface ring-2 ring-line-strong ring-inset",
            )}
          />
          <span className={cn("block text-[15px]", step.state === "upcoming" ? "text-muted" : "font-semibold text-ink")}>{step.label}</span>
          <span className="sr-only">{t(`states.${step.state}`)}</span>
          {step.hint ? <span className="block text-[13.5px] text-muted">{step.hint}</span> : null}
        </li>
      ))}
    </ol>
  );
}
