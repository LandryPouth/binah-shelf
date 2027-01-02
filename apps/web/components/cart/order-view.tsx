import type { Order, Payment } from "@binah/openapi-client";
import { BookCover } from "@binah/ui/components/book-cover";
import { Button } from "@binah/ui/components/button";
import { cn } from "@binah/ui/lib/utils";
import { ChevronLeftIcon } from "lucide-react";
import { CopyLanguage } from "@/components/catalog/copy-language";
import { useTranslations } from "next-intl";
import { eyebrowClass } from "@/components/home/section-head";
import { ReaderEscrowLine } from "@/components/orders/escrow-line";
import { ReaderRefundLines } from "@/components/orders/refund-line";
import { HandedOverLine, HandoverCode } from "@/components/orders/handover-code";
import type { OrderEscrow } from "@/lib/escrow";
import { OrderActions } from "@/components/orders/order-actions";
import { OrderStatus } from "@/components/orders/order-status";
import { OrderTimeline } from "@/components/orders/order-timeline";
import { ReaderWhatsApp } from "@/components/orders/whatsapp-contact";
import { PayOrder } from "@/components/payments/pay-order";
import { Link } from "@/i18n/navigation";
import { useFormat } from "@/lib/format";
import { ServiceFeeLine } from "@/components/orders/service-fee-line";
import { useHandoverWords } from "@/components/orders/handover-words";
import { routes } from "@/lib/navigation";
import { doualaTime } from "@/lib/orders";
import { holdsMoney } from "@/lib/payments";
import { allRefunded, type OrderRefund, refundedWhole } from "@/lib/refunds";

/**
 * One order (story 07-01, completed by 07-05): its ref and status with its history, the books as
 * bought (the order's snapshot, never the copies read back), the total, when the hold ends, and how
 * it is handed over as frozen at the checkout (story 07-04: delivery or pickup, never who delivers
 * (owner's decision of 12/12/2026), its fee, the address or the pickup slot). While it awaits
 * payment, « Annuler la commande »; once ended unpaid, « Remettre dans le panier » (`OrderActions`).
 * Story 08-01: « Payer 14 000 F » while it awaits payment; a payment under way, unknown or received is
 * said and followed, the order ended or not; one that cannot be read (`paymentUnread`) is said so, with no « Payer ».
 * Its status then follows the payment, not the order: received, or being checked once the reservation is over.
 * Story 09-01: « Votre code de remise » while ready, « Remise le … » after.
 * Story 09-02: « Où en est la commande » (`OrderTimeline`, board Suivi) in place of 07-05's history.
 * Story 09-04: « Un souci avec cette commande ? » while a dispute may be opened, « Voir le litige » once one exists.
 * Story 08-13: under the total, where the money stands (`ReaderEscrowLine`).
 * Story 08-07: what is given back (`ReaderRefundLines`), in place of the payment's notice; money
 * received and given back no longer holds the order, so « Remettre dans le panier » comes back.
 * An order refunded whole shows no handover code.
 * `children`: « Votre avis sur <boutique> » (story 18-04), shown under the header.
 */
export function OrderView({ order, readerName, disputeEntry = null, escrow = null, payment = null, paymentUnread = false, refunds = [], children }: { order: Order; readerName: string; disputeEntry?: "open" | "see" | null; escrow?: OrderEscrow | null; payment?: Payment | null; paymentUnread?: boolean; refunds?: readonly OrderRefund[]; children?: React.ReactNode }) {
  const format = useFormat();
  const t = useTranslations("orders");
  const tBook = useTranslations("book");
  const pending = order.status === "PENDING_PAYMENT";
  const refundDue = payment?.state === "REFUND_DUE";
  const holding = holdsMoney(payment) && !(refundDue && allRefunded(refunds));
  const paymentStatus =
    !holding || order.status === "CANCELLED"
      ? undefined
      : payment.state === "REFUND_DUE"
        ? t("payment.refundDue.status")
        : payment.orderEnded || !pending
          ? t("payment.checking.status")
          : undefined;
  // Money received for it is given back: there is nothing to pay or follow, and no book is held for it.
  const givenBack = pending && refundDue;
  const awaiting = pending && !paymentStatus && !givenBack;
  return (
    <article data-slot="order" className="pb-24">
      <header className="pb-5 desktop:pb-[30px]">
        <Link href={routes.orders} className="inline-flex items-center gap-1 text-[13.5px] text-muted no-underline hover:text-ink">
          <ChevronLeftIcon aria-hidden="true" className="size-4" />
          {t("back")}
        </Link>
        <p className={cn(eyebrowClass, "mt-4")}>{t("eyebrow")}</p>
        <h1 className="mt-3 font-serif text-[34px] leading-[1.02] text-ink desktop:text-[48px]">{t("title", { ref: order.ref })}</h1>
        <OrderStatus order={order} label={paymentStatus} className="mt-3" />
        <HandedOverLine order={order} day={order.handedOverAt ? format.dayMonth(order.handedOverAt) : ""} time={order.handedOverAt ? doualaTime(order.handedOverAt, format.locale) : ""} />
        <ReaderWhatsApp order={order} readerName={order.handover?.recipientName || readerName} className="mt-3.5" />
        {refundedWhole(refunds) ? null : <HandoverCode order={order} />}
        {awaiting ? (
          <div data-slot="order-hold" className="mt-3.5 max-w-[560px] text-base text-ink-2">
            {order.handover ? <p className="font-semibold text-ink">{t("created")}</p> : null}
            <p>{t("held", { time: doualaTime(order.holdExpiresAt, format.locale) })}</p>
          </div>
        ) : null}
        <ReaderRefundLines refunds={refunds} />
        {(holding && !(refundDue && refunds.length > 0)) || paymentUnread ? (
          <p data-slot="order-payment" className="mt-3.5 max-w-[560px] text-base text-ink-2">
            {!holding
              ? t("payment.notice.unread")
              : payment.state === "REFUND_DUE"
                ? t("payment.refundDue.text", { amount: format.price(payment.amountXaf) })
                : payment.orderEnded || !pending
                  ? t("payment.checking.ended")
                  : payment.operator === "ORANGE" && payment.state === "WAITING_PHONE"
                    ? t("payment.notice.underWayOrange")
                    : t("payment.notice.underWay")}
          </p>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-2.5 empty:hidden">
          {!givenBack && ((pending && !paymentUnread) || holding) ? <PayOrder order={order} payment={payment} /> : null}
          <OrderActions order={order} paymentHolds={holding} paymentUnread={paymentUnread} />
          {disputeEntry ? (
            <Button asChild variant="outline" className="h-11.5 rounded-full px-5.5">
              <Link href={`${routes.orders}/${order.ref}/dispute`}>{t(`dispute.${disputeEntry}`)}</Link>
            </Button>
          ) : null}
        </div>
      </header>

      {children}

      <div className="grid gap-8 desktop:grid-cols-[minmax(0,1fr)_340px] desktop:items-start desktop:gap-11">
        <div className="grid min-w-0 gap-8">
          <OrderTimeline timeline={order.timeline} mode={order.mode} handedOverByAdmin={order.handedOverByAdmin} />
          <section aria-labelledby="order-books" className="min-w-0 rounded-dialog border border-line bg-surface p-4.5 desktop:p-6">
            <h2 id="order-books" className="font-semibold text-ink">
              {order.store.name} <span className="font-normal text-muted">· {order.store.district}</span>
            </h2>
            <ul aria-label={t("books")} className="mt-2 divide-y divide-line">
              {order.items.map((item, index) => (
                <li key={`${item.listingId ?? "gone"}-${index}`} className="grid grid-cols-[56px_minmax(0,1fr)_auto] gap-3.5 py-4">
                  <span className="flex aspect-[3/4] items-center justify-center overflow-hidden rounded-tile bg-mist">
                    <BookCover
                      title={item.title}
                      author={item.author}
                      photo={item.photoUrl ? { src: item.photoUrl, alt: "" } : undefined}
                      className={item.photoUrl ? "w-full" : "w-[70%]"}
                    />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-serif text-[20px] leading-[1.1] text-ink">{item.title}</span>
                    <span className="block text-[13px] text-muted">{item.author}</span>
                    <CopyLanguage language={item.language} className="block text-[13px] text-muted" />
                    <span className="mt-1.5 block text-[12.5px] text-ink-2">
                      {tBook(`conditions.${item.condition}`)} · {t("quantity", { count: item.quantity })}
                    </span>
                  </span>
                  <span className="self-start font-mono text-[17px] whitespace-nowrap text-ink">{format.price(item.unitPriceXaf * item.quantity)}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <aside aria-labelledby="order-summary" className="rounded-dialog border border-line bg-surface p-4.5 desktop:p-6">
          <h2 id="order-summary" className="text-xs font-semibold tracking-[0.12em] text-muted uppercase">
            {t("summary")}
          </h2>
          <dl className="mt-3 text-[14.5px]">
            <Line label={t("booksTotal")} value={format.price(order.booksXaf)} />
            <Line label={t(`modes.${order.mode}`)} value={order.deliveryFeeXaf === 0 ? t("free") : format.price(order.deliveryFeeXaf)} />
            <ServiceFeeLine fee={order.serviceFeeXaf} />
            <Line label={t("total")} value={format.price(order.totalXaf)} strong />
          </dl>
          <ReaderEscrowLine escrow={escrow} />
          <Handover order={order} />
        </aside>
      </div>
    </article>
  );
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-4 py-2.5", strong ? "" : "border-b border-line")}>
      <dt className={strong ? "font-semibold text-ink" : "text-ink-2"}>{label}</dt>
      <dd className={cn("font-mono text-ink", strong && "text-[22px]")}>{value}</dd>
    </div>
  );
}


/** Where the books go: the frozen address or pickup slot (story 07-04), or the shop's address for an order of 07-01. */
function Handover({ order }: { order: Order }) {
  const t = useTranslations("orders");
  const words = useHandoverWords();
  const handover = order.handover;
  if (!handover)
    return (
      <p data-slot="order-pickup" className="mt-3 text-[13.5px] text-ink-2">
        {order.store.address ? t("pickupAt", { address: order.store.address }) : t("pickupAtShop", { shop: order.store.name })}
      </p>
    );
  if (order.mode === "CUSTOMER_PICKUP")
    return (
      <p data-slot="order-pickup" className="mt-3 text-[13.5px] text-ink-2">
        {t("pickupSlot", { slot: words.slot(handover), address: handover.pickupAddress ?? "" })}
      </p>
    );
  return (
    <div data-slot="order-delivery" className="mt-3 text-[13.5px] text-ink-2">
      <p>{t("deliveryTo", { zone: words.zone(handover), delay: words.delay(handover) })}</p>
      <p>{t("address", { name: handover.recipientName, line: handover.addressLine ?? "", district: handover.district ?? "" })}</p>
      {handover.landmark ? <p>{t("landmark", { landmark: handover.landmark })}</p> : null}
    </div>
  );
}
