"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useFormat } from "@/lib/format";
import type { OrderRefund } from "@/lib/refunds";

/**
 * What is given back on the reader's order, a line each (story 08-07): under way, or sent on its day.
 * A refund waiting or refused reads « en cours » too: the money is owed and followed.
 */
export function ReaderRefundLines({ refunds }: { refunds: readonly OrderRefund[] }) {
  const t = useTranslations("orders.refund");
  const format = useFormat();
  const list = useFormatter();
  const text = ({ cause, state, whole, books, amountXaf, at }: OrderRefund) => {
    const values = { amount: format.price(amountXaf), date: format.date(at) };
    const done = state === "REFUNDED";
    // A payment given back whole because it paid nothing says why.
    if (cause === "LATE_PAYMENT") return done ? t("late.done", values) : t("late.pending", values);
    if (cause === "DOUBLE_PAYMENT") return done ? t("twice.done", values) : t("twice.pending", values);
    if (cause === "SHOP_SUSPENDED_PAID") return done ? t("suspended.done", values) : t("suspended.pending", values);
    if (done) return t("done", values);
    return whole || books.length === 0 ? t("pending", values) : t("pendingBooks", { ...values, titles: list.list(books, { type: "conjunction" }) });
  };
  return refunds.length > 0 ? (
    <div data-slot="order-refunds" className="mt-3.5 grid max-w-[560px] gap-1.5 text-base text-ink-2">
      {refunds.map((refund, index) => (
        <p key={index}>{text(refund)}</p>
      ))}
    </div>
  ) : null;
}

/**
 * Under the shop's « Pour vous »: the books given back and what it still receives, or the whole order
 * refunded (its parcel not to be handed over).
 */
export function ShopRefundLine({ refunds, shopReceivesXaf, handedOver }: { refunds: readonly OrderRefund[]; shopReceivesXaf: number | null; handedOver: boolean }) {
  const t = useTranslations("sellerParcel.money.refund");
  const format = useFormat();
  const list = useFormatter();
  if (refunds.length === 0 || shopReceivesXaf === null) return null;
  const whole = refunds.some((refund) => refund.whole);
  return (
    <p data-slot="parcel-refund" className="mt-3 text-[13.5px] font-medium text-ink">
      {!whole
        ? t("books", { titles: list.list(refunds.flatMap((refund) => refund.books), { type: "conjunction" }), amount: format.price(shopReceivesXaf) })
        : handedOver
          ? t("wholeHandedOver")
          : t("whole")}
    </p>
  );
}
