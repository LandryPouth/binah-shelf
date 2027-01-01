"use client";

import type { Order, Payment } from "@binah/openapi-client";
import { formatCameroonPhone } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { cn } from "@binah/ui/lib/utils";
import { CheckIcon, ChevronLeftIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { DialScreen } from "@/components/payments/dial-code";
import { DuplicateScreen } from "@/components/payments/duplicate-screen";
import { PayOrder } from "@/components/payments/pay-order";
import { CheckAgain, Clock, Steps, type StepState, textClass, titleClass } from "@/components/payments/payment-parts";
import { Link, useRouter } from "@/i18n/navigation";
import { useFormat } from "@/lib/format";
import { routes } from "@/lib/navigation";
import { doualaTime } from "@/lib/orders";
import { fetchPayment, outOfDate, PAYMENT_POLL_FOR_MS, PAYMENT_POLL_MS, PAYMENT_SLOW_POLL_MS } from "@/lib/payments";
import { LinkOrSearch } from "@/components/search/search-drawer-trigger";

/**
 * `/orders/BNH-…/pay` (story 08-01, boards Paiement and Paiement-mobile): « Confirmez sur votre
 * téléphone » while the operator waits for the reader's code, then « C'est payé ». Everything said
 * is the API's (`GET …/payments/current`, every 3 s): nothing here decides that an order is paid
 * (rule A4). After 3 minutes, or when the API does not know, « Vérification en cours »: the server
 * keeps reading the operator, and the reader is told not to pay twice and when the order ends unless
 * the payment is confirmed. Money received for an order
 * that could no longer be paid is said received and owed back, with no date (story 08-07 sends it).
 * Story 08-02: an Orange payment awaiting its payer shows its code's screens (`DialScreen`), reads for
 * 5 minutes then every 30 s, at once when the page is shown again, and never ends on « Vérification
 * en cours ».
 * Story 08-11: a payment refused as a probable duplicate says how long to wait (`DuplicateScreen`).
 * The focus is never lost: when the element that held it goes, the new title takes it.
 */
export function PaymentView({ order, payment: first }: { order: Pick<Order, "ref" | "status" | "mode" | "totalXaf" | "handover" | "holdExpiresAt" | "store">; payment: Payment }) {
  const t = useTranslations("orders.payment");
  const router = useRouter();
  // For the polling effect, which a new `router` object must not restart (it would reset the wait).
  const routerRef = useRef(router);
  // `at`: when the browser asked for this answer; null for the server's render, or once it is known out of date.
  const [{ payment, at }, setRead] = useState<{ payment: Payment; at: number | null }>({ payment: first, at: null });
  // Each « Réessayer » is a new wait.
  const [wait, setWait] = useState(0);
  const [overdue, setOverdue] = useState(false);
  const waiting = payment.state === "WAITING_PHONE";
  // The latest read or « Payer » of `readNow`: an older answer that comes after it is dropped.
  const turn = useRef(0);
  // A tap led to a read whose end is not known yet: a later read that overtakes it owes its failure too.
  const owed = useRef(false);
  const region = useRef<HTMLDivElement>(null);
  const focused = useRef<Element | null>(null);
  useEffect(() => {
    const held = focused.current;
    // Lost: on the page's body, or in an overlay already closed, which leaves once its animation ends.
    const active = document.activeElement;
    if (!held || held.isConnected || (active && active !== document.body && !active.closest("[data-state=closed]"))) return;
    focused.current = null;
    const title = region.current?.querySelector("h1");
    title?.setAttribute("tabindex", "-1");
    title?.focus();
  });
  const dialling = waiting && payment.operator === "ORANGE";

  useEffect(() => {
    if (!waiting) return;
    const until = Date.now() + PAYMENT_POLL_FOR_MS[payment.operator];
    let stopped = false;
    let latest = 0;
    let timer: ReturnType<typeof setTimeout>;
    const read = async () => {
      if (stopped) return;
      clearTimeout(timer);
      const turn = ++latest;
      const asked = Date.now();
      const answer = await fetchPayment(order.ref);
      // A read started since answers instead.
      if (stopped || turn !== latest) return;
      // Signed out, or no payment of theirs to read: asking again would say the same for ever.
      if (!answer.ok && (answer.error === "signedOut" || answer.error === "refused")) {
        stopped = true;
        return routerRef.current.refresh();
      }
      // A lost answer changes nothing: the next one says.
      if (answer.ok) setRead({ payment: answer.payment, at: asked });
      const late = Date.now() >= until;
      if (late) setOverdue(true);
      // MTN stops here, checked by hand. An Orange screen stays and says what may still be done, so it
      // reads on until the order ended and the words changed.
      if (late && payment.operator !== "ORANGE") return;
      timer = setTimeout(() => void read(), late ? PAYMENT_SLOW_POLL_MS : PAYMENT_POLL_MS);
    };
    // An Orange screen reads at once: its code shows only as the API says it now.
    timer = setTimeout(() => void read(), payment.operator === "ORANGE" ? 0 : PAYMENT_POLL_MS);
    // Back from the dialer, or the page shown again.
    const back = () => {
      if (document.visibilityState === "visible") void read();
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("pageshow", back);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("pageshow", back);
    };
  }, [waiting, wait, order.ref, payment.operator]);

  async function readAgain() {
    const asked = Date.now();
    const answer = await fetchPayment(order.ref);
    if (!answer.ok) {
      if (answer.error === "signedOut") return router.refresh();
      toast.error(t("checking.unreadable"));
      return;
    }
    setRead({ payment: answer.payment, at: asked });
    if (answer.payment.state === "WAITING_PHONE") {
      setOverdue(false);
      setWait((n) => n + 1);
    }
  }

  /**
   * Reads the payment for the screens of a duplicate; false once there is no more reading to do.
   * `said`: a tap led to this read, so its failure is told; what is shown is then out of date, and the
   * screen of a duplicate reads on until one succeeds (story 08-11).
   */
  async function readNow(said = false) {
    if (said) owed.current = true;
    const mine = ++turn.current;
    const asked = Date.now();
    const answer = await fetchPayment(order.ref);
    if (mine !== turn.current) return true;
    if (answer.ok) {
      owed.current = false;
      setRead({ payment: answer.payment, at: asked });
      if (answer.payment.state === "WAITING_PHONE") setOverdue(false);
      return true;
    }
    if (answer.error !== "signedOut" && answer.error !== "refused") {
      if (owed.current) {
        owed.current = false;
        toast.error(t("checking.unreadable"));
        setRead((read) => ({ payment: outOfDate(read.payment, read.at), at: null }));
      }
      return true;
    }
    router.refresh();
    return false;
  }

  function onAsked(next: Payment, askedAt: number) {
    turn.current += 1;
    owed.current = false;
    setRead({ payment: next, at: askedAt });
    setOverdue(false);
    setWait((n) => n + 1);
  }

  // Past the wait, MTN is being checked. An Orange screen stays, unless the API never said what to show.
  const shown = waiting && overdue && (!dialling || payment.dial?.step === "ASKING" || at === null) ? "CHECKING" : payment.state;
  return (
    <article data-slot="payment" data-state={shown} className="pb-24">
      <Link href={`${routes.orders}/${order.ref}`} className="inline-flex items-center gap-1 text-[13.5px] text-muted no-underline hover:text-ink">
        <ChevronLeftIcon aria-hidden="true" className="size-4" />
        <OrderRef order={order} />
      </Link>
      <div
        aria-live="polite"
        className="mt-6 desktop:mt-10"
        ref={region}
        onFocus={(event) => {
          // An overlay's focus bubbles here too (React), from outside this region: not held.
          if (region.current?.contains(event.target)) focused.current = event.target;
        }}
      >
        {shown === "PAID" ? (
          <Paid order={order} />
        ) : shown === "FAILED" && payment.failure === "DUPLICATE" ? (
          <div>
            <Pill tone="plain">{t("failure.status")}</Pill>
            <DuplicateScreen order={order} payment={payment} readAt={at} onRead={readNow} onAsked={onAsked} />
          </div>
        ) : shown === "FAILED" ? (
          <Failed order={order} payment={payment} onAsked={onAsked} onRead={readNow} />
        ) : shown === "CHECKING" ? (
          <Checking order={order} ended={payment.orderEnded} onRead={readAgain} />
        ) : shown === "REFUND_DUE" ? (
          <RefundDue order={order} payment={payment} />
        ) : dialling ? (
          <DialScreen order={order} payment={payment} readAt={at} onRead={readAgain} />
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
  return <Clock slot="hold-countdown" seconds={left} hint={t("countdownHint")} />;
}

/** `ended`: the order is over while the request may still be on the phone: it must not be confirmed. */
function Checking({ order, ended, onRead }: { order: Pick<Order, "ref" | "holdExpiresAt">; ended: boolean; onRead: () => Promise<void> }) {
  const t = useTranslations("orders.payment");
  const format = useFormat();
  return (
    <div>
      <Pill tone="wait">{t("checking.status")}</Pill>
      <h1 className={titleClass}>{t("checking.title")}</h1>
      <p className={textClass}>{ended ? t("checking.ended") : t("checking.text", { time: doualaTime(order.holdExpiresAt, format.locale) })}</p>
      <CheckAgain orderRef={order.ref} onRead={onRead} />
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

function Failed({ order, payment, onAsked, onRead }: { order: Pick<Order, "ref" | "status" | "totalXaf" | "handover" | "holdExpiresAt">; payment: Payment; onAsked: (payment: Payment, askedAt: number) => void; onRead: (said?: boolean) => Promise<boolean> }) {
  const t = useTranslations("orders.payment");
  return (
    <div>
      <Pill tone="plain">{t("failure.status")}</Pill>
      <h1 className={titleClass}>{t("failure.title")}</h1>
      <p className={textClass}>{t(`failure.reasons.${payment.failure ?? "UNAVAILABLE"}`)}</p>
      <div className="mt-6.5 flex flex-wrap gap-3">
        {order.status === "PENDING_PAYMENT" && !payment.orderEnded ? <PayOrder order={order} payment={payment} label={t("retry")} onAsked={onAsked} onRead={onRead} /> : null}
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
            <LinkOrSearch href={routes.search}>{t("paid.search")}</LinkOrSearch>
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
