"use client";

import { useTranslations } from "next-intl";
import type { OrderEscrow } from "@/lib/escrow";
import { type Format, useFormat } from "@/lib/format";
import { doualaTime } from "@/lib/orders";

/**
 * Where the money stands, in one line (story 08-13): under the reader's total, or under the shop's
 * « Pour vous ». Dates only, never an amount. Two components, one per catalogue: a page is sent its
 * own messages only.
 */
export function ReaderEscrowLine({ escrow }: { escrow: OrderEscrow | null }) {
  const t = useTranslations("orders.escrow");
  const format = useFormat();
  return <Line text={escrow ? textOf(t, format, escrow) : null} />;
}

export function ShopEscrowLine({ escrow }: { escrow: OrderEscrow | null }) {
  const t = useTranslations("sellerParcel.money.escrow");
  const format = useFormat();
  return <Line text={escrow ? textOf(t, format, escrow) : null} />;
}

/** Both catalogues hold these keys, and a test renders each (`order-escrow.test.tsx`). */
type Say = (key: "held" | "until" | "dispute" | "refund" | "released", values?: Record<string, string>) => string;

/** A refunded payment says nothing yet (08-07). */
function textOf(t: Say, format: Format, { state, releasesFrom, closedAt }: OrderEscrow): string | null {
  switch (state) {
    case "HELD":
      return releasesFrom ? t("until", { date: format.dayMonth(releasesFrom), time: doualaTime(releasesFrom, format.locale) }) : t("held");
    case "HELD_DISPUTE":
      return t("dispute");
    case "HELD_REFUND":
      return t("refund");
    case "RELEASED":
      return closedAt ? t("released", { date: format.date(closedAt) }) : null;
    default:
      return null;
  }
}

function Line({ text }: { text: string | null }) {
  return text ? (
    <p data-slot="order-escrow" className="mt-3 text-[13.5px] text-ink-2">
      {text}
    </p>
  ) : null;
}
