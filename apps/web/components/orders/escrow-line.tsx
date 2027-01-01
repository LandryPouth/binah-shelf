"use client";

import { useTranslations } from "next-intl";
import type { OrderEscrow } from "@/lib/escrow";
import { type Format, useFormat } from "@/lib/format";
import { doualaTime } from "@/lib/orders";

/**
 * Where the money stands, in one line (story 08-13): under the reader's total, or under the shop's
 * « Pour vous ». Dates only, never an amount, and only what holds now: no past time, no report once
 * none can be opened, no date when no payout is under way. Two components, one per catalogue: a
 * page is sent its own messages only; a test renders each state of both (`order-escrow.test.tsx`).
 */
export function ReaderEscrowLine({ escrow }: { escrow: OrderEscrow | null }) {
  const t = useTranslations("orders.escrow");
  const format = useFormat();
  return <Line text={escrow ? readerText(t, format, escrow) : null} />;
}

export function ShopEscrowLine({ escrow }: { escrow: OrderEscrow | null }) {
  const t = useTranslations("sellerParcel.money.escrow");
  const format = useFormat();
  return <Line text={escrow ? shopText(t, format, escrow) : null} />;
}

/** The keys both catalogues hold. */
type SharedKey = "held" | "until" | "stopped" | "releasing" | "dispute" | "refund" | "released";
type Say<Key extends string = SharedKey> = (key: Key, values?: Record<string, string>) => string;

const when = (format: Format, at: string) => ({ date: format.dayMonth(at), time: doualaTime(at, format.locale) });

/** The reader also reads until when a problem can be reported: 24 h, whenever the payout is. */
function readerText(t: Say<SharedKey | "untilOnly" | "report" | "refunded">, format: Format, escrow: OrderEscrow): string | null {
  const { state, releasesFrom, disputeUntil } = escrow;
  if (state === "REFUNDED") return t("refunded");
  if (state !== "HELD" && state !== "HELD_STOPPED") return commonText(t, format, escrow);
  if (releasesFrom && releasesFrom === disputeUntil) return t("until", when(format, releasesFrom));
  const held = state === "HELD_STOPPED" ? t("stopped") : releasesFrom ? t("untilOnly", when(format, releasesFrom)) : t("held");
  return disputeUntil ? `${held} ${t("report", when(format, disputeUntil))}` : held;
}

function shopText(t: Say, format: Format, escrow: OrderEscrow): string | null {
  const { state, releasesFrom } = escrow;
  if (state === "HELD") return releasesFrom ? t("until", when(format, releasesFrom)) : t("held");
  if (state === "HELD_STOPPED") return t("stopped");
  return commonText(t, format, escrow);
}

/** A refunded payment says nothing more to the shop: its parcel page says it (`ShopRefundLine`, 08-07). */
function commonText(t: Say, format: Format, { state, closedAt }: OrderEscrow): string | null {
  switch (state) {
    case "RELEASING":
      return t("releasing");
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
