import type { SellerOrderRow, SellerOrders } from "@binah/openapi-client";
import { Badge } from "@binah/ui/components/badge";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { sectionTitleClass } from "@/components/home/section-head";
import { useHandoverWords } from "@/components/orders/handover-words";
import { useFormat } from "@/lib/format";
import { dueOf } from "@/lib/seller-orders";
import { AcceptButton, ParcelLink } from "./parcel-actions";

/**
 * « Vos colis » (story 07-06; boards Vendeur-colis and Vendeur-colis-mobile): the date in Douala,
 * the title, the sentence of counts, then the lanes « À accepter · réponse sous N h » (N: `acceptHours`, from the API) and
 * « À préparer », one row per order, the most urgent first. Story 09-01: « À remettre » (ready,
 * both modes: the board's « En route » is one of them) with « Saisir le code », and « Remis cette
 * semaine » once a parcel is. `now`: the moment the countdowns are read at (the server's render).
 * `readOnly` (a suspended shop, story 10-03): the rows without « Accepter » nor their action link.
 */
export function Parcels({ orders, today, now, readOnly = false }: { orders: SellerOrders; today: string; now: Date; readOnly?: boolean }) {
  const t = useTranslations("sellerParcels");
  const { toAccept, toPrepare, toHandOver, handedOver } = orders.counts;
  return (
    <div data-slot="parcels" className="pb-16">
      <header className="pt-2 pb-2 desktop:pt-6">
        <p className="text-[13px] font-medium tracking-[0.08em] text-muted uppercase">{today}</p>
        <h1 className={cn("mt-2 text-ink", sectionTitleClass)}>{t("title")}</h1>
        <p className="mt-3 text-[16px] text-ink-2">{t("summary", { toAccept, toPrepare })}</p>
      </header>
      <Lane id="a-accepter" title={t("lanes.toAccept")} hint={t("lanes.toAcceptHint", { count: toAccept, hours: orders.acceptHours })} rows={orders.toAccept} now={now} readOnly={readOnly} />
      <Lane id="a-preparer" title={t("lanes.toPrepare")} hint={String(toPrepare)} rows={orders.toPrepare} now={now} readOnly={readOnly} />
      <Lane id="a-remettre" title={t("lanes.toHandOver")} hint={String(toHandOver)} rows={orders.toHandOver} now={now} readOnly={readOnly} />
      {handedOver > 0 ? <Lane id="remis" title={t("lanes.handedOver")} hint={String(handedOver)} rows={orders.handedOver} now={now} readOnly={readOnly} /> : null}
    </div>
  );
}

function Lane({ id, title, hint, rows, now, readOnly }: { id: string; title: string; hint: string; rows: SellerOrderRow[]; now: Date; readOnly: boolean }) {
  const t = useTranslations("sellerParcels");
  return (
    <section aria-labelledby={id} className="mt-11">
      <h2 id={id} className="flex items-baseline gap-3.5 border-b-2 border-ink pb-3.5 font-serif text-[30px] leading-none font-normal text-ink desktop:text-[38px]">
        {title} <small className="font-mono text-[13px] font-medium text-muted">{hint}</small>
      </h2>
      {rows.length ? (
        <ul aria-label={title}>
          {rows.map((row) => (
            <ParcelRow key={row.ref} row={row} now={now} readOnly={readOnly} />
          ))}
        </ul>
      ) : (
        <p className="border-b border-line px-1 py-5 text-[14.5px] text-muted">{t("lanes.empty")}</p>
      )}
    </section>
  );
}

/** One order (`.parcel`): the box with its count, the titles, who, ref and total, the mode and when, the action. */
export function ParcelRow({ row, now, readOnly = false }: { row: SellerOrderRow; now: Date; readOnly?: boolean }) {
  const t = useTranslations("sellerParcels");
  const format = useFormat();
  const words = useHandoverWords();
  const due = row.status === "PAID" ? dueOf(row.acceptBy, now) : null;
  const who = row.district ? `${row.buyer}, ${row.district}` : row.buyer;
  const handedAt = row.status === "HANDED_OVER" ? row.handedOverAt : null;
  const mode = handedAt
    ? t("handedOverAt", { day: format.dayMonth(handedAt), time: format.clockAt(handedAt) })
    : handoverOf(row, t(`modes.${row.mode}`), words, format.locale);
  return (
    <li
      data-slot="parcel"
      data-ref={row.ref}
      className="grid grid-cols-[70px_minmax(0,1fr)] items-center gap-3.5 border-b border-line px-1 py-5 desktop:grid-cols-[110px_minmax(0,1fr)_200px_180px] desktop:gap-6"
    >
      <span aria-hidden="true" className="relative block h-[46px] w-16 rounded-cover bg-illustration-kraft ring-1 ring-ink/25 ring-inset desktop:h-[66px] desktop:w-24">
        <span className="absolute inset-y-0 left-1/2 w-3.5 -translate-x-1/2 bg-surface/35" />
        <Badge className="absolute -top-2.5 -right-2 h-6 min-w-6 rounded-full bg-ink px-1.5 font-mono text-[12px] text-paper">{row.itemCount}</Badge>
      </span>
      <span className="min-w-0">
        {row.disputeOpen ? (
          <Badge data-slot="dispute-chip" className="mb-1.5 h-6 rounded-full bg-accent-soft px-2.5 text-[12px] font-semibold text-accent-strong">
            {t("dispute")}
          </Badge>
        ) : null}
        <span className="block truncate font-serif text-[22px] leading-[1.1] text-ink">{row.titles.map((title, index) => format.copyTitle(title, row.languages?.[index])).join(", ")}</span>
        <span className="mt-1 block text-[13px] text-muted">
          <span className="sr-only">{t("copies", { count: row.itemCount })} · </span>
          {who} · <span className="font-mono">{row.ref}</span> · <span>{t("forYou", { amount: format.price(row.payoutXaf) })}</span>
        </span>
        {/* Under the wide layout the board drops the mode column; its words stay, under the row's line. */}
        <span className="mt-1 block text-[13px] text-ink-2 desktop:hidden">
          {mode}
          {due ? <span className={cn("block font-mono font-medium", due.urgent ? "text-accent-strong" : "text-muted")}>{t(`due.${due.key}`, due.values)}</span> : null}
        </span>
      </span>
      <span className="hidden desktop:block">
        <span className="block text-[13.5px] text-ink">{mode}</span>
        {due ? <span className={cn("font-mono text-[13px] font-medium", due.urgent ? "text-accent-strong" : "text-muted")}>{t(`due.${due.key}`, due.values)}</span> : null}
      </span>
      <span className="col-span-full text-right desktop:col-span-1">
        {readOnly ? null : row.status === "PAID" ? <AcceptButton orderRef={row.ref} /> : <ParcelLink orderRef={row.ref} action={ACTIONS[row.status] ?? "prepare"} />}
      </span>
    </li>
  );
}

/** The row's link to its parcel: prepare it, type the reader's code, or look at a handed-over one. */
const ACTIONS: Partial<Record<SellerOrderRow["status"], "prepare" | "enterCode" | "view">> = {
  READY_FOR_HANDOVER: "enterCode",
  HANDED_OVER: "view",
};
/**
 * « Retrait à la boutique · lundi 14 déc. · 9 h – 12 h » / « Pickup at the shop · Monday 14 Dec · 9:00–12:00 », or the
 * delivery's delay (« Next-day delivery »): written in the page's language from the order's facts (story 16-04);
 * the label frozen in French at the checkout only when they are missing (an old order).
 */
function handoverOf(row: SellerOrderRow, modeWords: string, words: ReturnType<typeof useHandoverWords>, locale: string): string {
  if (row.mode === "CUSTOMER_PICKUP") {
    const slot = words.slot({ pickupWindow: row.pickupWindow, pickupSlot: row.handoverLabel });
    // French sets a weekday in lower case inside a line; English keeps its capital.
    return [modeWords, locale === "fr" ? slot.charAt(0).toLocaleLowerCase("fr") + slot.slice(1) : slot].filter(Boolean).join(" · ");
  }
  if (row.delay) return words.delay({ delay: row.delay, delayLabel: null });
  return [modeWords, row.handoverLabel?.toLocaleLowerCase()].filter(Boolean).join(" · ");
}
