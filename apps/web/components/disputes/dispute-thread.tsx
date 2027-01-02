"use client";

import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import type { DisputeDetail, DisputeItem, DisputeSide } from "@/lib/disputes";
import { useFormat } from "@/lib/format";
import type { OrderRefund } from "@/lib/refunds";

/**
 * « Échanges » of a dispute (story 09-04, boards Litige and Vendeur-commande): every step in order,
 * whoever wrote it (« Vous », the shop, the reader, Binah Shelf, « Compte supprimé »), when, its
 * words and its photos. The thread is the record; talking happens on WhatsApp (story 11-08).
 * Story 09-05: Binah Shelf's decision, its outcome and its reason as written; the owner's desk shows
 * the same thread (there the owner's own steps are « Vous », the reader is « Le lecteur »).
 * Story 08-07: a settled refund ends the thread with where it stands, on all three pages.
 */
type ThreadDispute = Pick<DisputeDetail, "entries" | "outcome" | "reason" | "status" | "decisionReason">;

export function DisputeThread({ dispute, items, storeName, refunds = [] }: { dispute: ThreadDispute; items: DisputeItem[]; storeName: string; refunds?: readonly OrderRefund[] }) {
  const t = useTranslations("disputes.thread");
  const tDisputes = useTranslations("disputes");
  const format = useFormat();
  const titleOf = (id: string) => {
    const item = items.find((one) => one.id === id);
    return item ? format.copyTitle(item.title, item.language) : "";
  };
  const decidedLabel = (outcome: ThreadDispute["outcome"], titles: string) =>
    outcome === "REFUND_ALL" ? t("kinds.DECIDED_REFUND_ALL") : outcome === "REFUND_ITEMS" ? t("kinds.DECIDED_REFUND_ITEMS", { titles }) : t("kinds.DECIDED_NO_REFUND");
  return (
    <ol aria-label={t("title")} className="mt-2">
      {dispute.entries.map((entry) => {
        const who = entry.mine ? t("you") : entry.authorDeleted ? t("deleted") : entry.side === "SHOP" ? storeName : entry.side === "READER" ? t("reader") : t("binah");
        const initial = (entry.side === "SHOP" ? storeName : who).trim().charAt(0).toUpperCase();
        return (
          <li key={entry.id} className="grid grid-cols-[36px_minmax(0,1fr)] gap-3 border-t border-line py-4 first:border-t-0">
            <span aria-hidden="true" className={cn("flex size-9 items-center justify-center rounded-full text-[14px] font-semibold", entry.side === "SYSTEM" || entry.side === "OWNER" ? "bg-ink text-paper" : entry.mine ? "bg-accent-soft text-accent-strong" : "bg-mist text-ink")}>
              {initial}
            </span>
            <div className="min-w-0">
              <p className="text-[14px]">
                <b className="font-semibold text-ink">{who}</b>{" "}
                <time dateTime={entry.createdAt} className="font-mono text-[11.5px] text-muted">
                  {format.dayMonth(entry.createdAt)} · {format.clockAt(entry.createdAt)}
                </time>
              </p>
              <p className="mt-0.5 text-[13px] font-medium text-ink-2">
                {entry.kind === "DISAGREE" && entry.disagreeReason
                  ? t("kinds.DISAGREE", { reason: tDisputes(`disagreeReasons.${entry.disagreeReason}`) })
                  : entry.kind === "REFUND_AGREED"
                    ? dispute.outcome === "REFUND_ALL"
                      ? t("kinds.REFUND_ALL")
                      : t("kinds.REFUND_ITEMS", { titles: entry.itemIds.map(titleOf).filter(Boolean).join(", ") })
                    : entry.kind === "DECIDED"
                      ? decidedLabel(dispute.outcome, entry.itemIds.map(titleOf).filter(Boolean).join(", "))
                    : entry.kind === "ESCALATED" && entry.side === "SYSTEM"
                      ? t("kinds.ESCALATED_SYSTEM")
                      : entry.kind === "OPENED"
                        ? t("kinds.OPENED", { reason: tDisputes(`reasons.${dispute.reason}`) })
                        : entry.kind === "MESSAGE"
                          ? null
                          : t(`kinds.${entry.kind}`)}
              </p>
              {entry.text ? <p className="mt-1 text-[14.5px] whitespace-pre-line text-ink-2">{entry.text}</p> : null}
              {entry.kind === "DECIDED" && dispute.decisionReason ? <p className="mt-1 text-[14.5px] whitespace-pre-line text-ink-2">{dispute.decisionReason}</p> : null}
              {entry.photos.length > 0 ? (
                <ul aria-label={t("photos")} className="mt-2.5 flex flex-wrap gap-2">
                  {entry.photos.map((url, index) => (
                    <li key={url}>
                      <a href={url} target="_blank" rel="noreferrer" className="block size-[72px] overflow-hidden rounded-tile bg-mist desktop:size-[86px]">
                        {/* A Cloudinary photo of the dispute, shown to the order's parties only: not for next/image's cache. */}
                        {/* oxlint-disable-next-line nextjs/no-img-element */}
                        <img src={url} alt={t("photo", { n: index + 1 })} className="size-full object-cover" />
                      </a>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </li>
        );
      })}
      {dispute.outcome === "REFUND_ALL" || dispute.outcome === "REFUND_ITEMS" ? <RefundState refunds={refunds} /> : null}
    </ol>
  );
}

/** The dispute's refund (the order's other payments given back are not its): under way, sent, or not written yet. */
function RefundState({ refunds }: { refunds: readonly OrderRefund[] }) {
  const t = useTranslations("disputes.thread.refund");
  const format = useFormat();
  const refund = refunds.find((one) => one.cause === "DISPUTE_AGREED" || one.cause === "DISPUTE_DECIDED");
  return (
    <li data-slot="dispute-refund" className="border-t border-line py-4 text-[14px] text-ink-2">
      {!refund ? t("soon") : refund.state === "REFUNDED" ? t("done", { amount: format.price(refund.amountXaf), date: format.date(refund.at) }) : t("pending", { amount: format.price(refund.amountXaf) })}
    </li>
  );
}

/** Where the dispute stands, in one line: who must act next. */
export function DisputeStatusLine({ dispute, side, storeName, className }: { dispute: DisputeDetail; side: DisputeSide; storeName: string; className?: string }) {
  const t = useTranslations("disputes");
  const open = dispute.status === "OPEN" || dispute.status === "SHOP_ANSWERED";
  const key =
    open && dispute.shopProposedResolvedAt
      ? `proposed_${side}`
      : open
        ? `${dispute.status}_${side}`
        : dispute.status === "RESOLVED"
          ? `RESOLVED_${dispute.outcome ?? "NO_REFUND"}`
          : dispute.status;
  return <p className={cn("text-[14.5px] text-ink-2", className)}>{t(`status.${key}`, { shop: storeName })}</p>;
}
