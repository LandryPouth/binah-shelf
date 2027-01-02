"use client";

import type { DeskPayout } from "@binah/openapi-client";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { useId } from "react";
import { unbroken, useFormat } from "@/lib/format";
import type { PayoutActionName } from "@/lib/payout-desk";
import { rowClass } from "../desk-row";
import { HeldReason } from "./held-reason";
import { PayoutActions } from "./payout-actions";

/** The state a row says: a payout given up is « Annulé », not refused; a queued one no send can take is not « En route ». */
const stateOf = (item: DeskPayout) => (item.status === "FAILED" && item.reason === "CANCELLED" ? "CANCELLED" : item.waiting ? "WAITING" : item.status);

/**
 * The payouts, newest first: state and day, the shop with why it waits and each call to MMGate, the
 * amount and the masked number, the actions. Never a whole number.
 */
export function PayoutList({ items, label, onDecide }: { items: DeskPayout[]; label: string; onDecide: (id: string, action: PayoutActionName, reason: string) => void }) {
  const t = useTranslations("adminPayouts");
  const format = useFormat();
  const id = useId();

  return (
    <ul aria-label={label} className="border-t-2 border-ink">
      {items.map((item) => {
        // An unknown answer has no reason of its own: its state says it.
        const why = item.status === "UNKNOWN" ? "UNKNOWN" : item.reason === "REFUSED" && item.notPayable ? "REFUSED_NOT_PAYABLE" : item.reason;
        // Why a held payout has no « Relancer »: the API refuses it for the same reason.
        const notOffered = item.notPayable
          ? t("actions.resume.notOffered")
          : item.overDailyMax
            ? t("actions.resume.notOfferedAbove")
            : item.noRoom
              ? item.roomAt
                ? t("actions.resume.notOfferedRoom", { at: format.dateTime(item.roomAt) })
                : t("actions.resume.notOfferedRoomBusy")
              : null;
        return (
          <li key={item.id} className={rowClass} data-payout={item.id}>
            <span>
              <span className={cn("block text-[14px] font-medium", item.status === "HELD" || item.status === "UNKNOWN" ? "text-accent-strong" : "text-muted")}>{t(`states.${stateOf(item)}`)}</span>
              <span className="mt-1 block font-mono text-[13px] text-muted">{format.calendarDay(item.day)}</span>
            </span>
            <span className="min-w-0">
              <span id={`${id}-${item.id}`} className="block font-serif text-2xl leading-[1.1] break-words text-ink">
                {item.shopName}
              </span>
              {why ? (
                <span className="mt-1 block text-[14px] break-words text-ink-2">
                  <HeldReason reason={why} number={unbroken(item.numberMasked)} resumable={item.actions.includes("resume")} />
                </span>
              ) : null}
              {item.status === "HELD" && notOffered ? <span className="mt-1 block text-[14px] break-words text-ink-2">{notOffered}</span> : null}
              {item.parts.length ? (
                <ul aria-label={t("parts.label")} className="mt-1.5 text-[13px] text-muted">
                  {item.parts.map((part, index) => (
                    <li key={index}>{t("parts.line", { amount: format.price(part.amountXaf), state: t(`parts.states.${part.state}`), at: format.dateTime(part.at) })}</li>
                  ))}
                </ul>
              ) : null}
            </span>
            <span className="text-[13.5px] text-ink-2">
              <span className="block font-mono text-[15px] text-ink tabular-nums">{format.price(item.amountXaf)}</span>
              {item.sentXaf > 0 && item.sentXaf < item.amountXaf ? <span className="block">{t("parts.sent", { paid: format.price(item.sentXaf), amount: format.price(item.amountXaf) })}</span> : null}
              <span className="block font-mono">{unbroken(item.numberMasked)}</span>
            </span>
            <PayoutActions item={item} describedBy={`${id}-${item.id}`} onDecide={(action, reason) => onDecide(item.id, action, reason)} />
          </li>
        );
      })}
    </ul>
  );
}
