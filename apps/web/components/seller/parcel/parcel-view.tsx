"use client";

import type { SellerParcel, SellerParcelItem } from "@binah/openapi-client";
import { BookCover } from "@binah/ui/components/book-cover";
import { Button } from "@binah/ui/components/button";
import { CopyLanguage } from "@/components/catalog/copy-language";
import { Checkbox } from "@binah/ui/components/checkbox";
import { Label } from "@binah/ui/components/label";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { useHandoverWords } from "@/components/orders/handover-words";
import { OrderTimeline } from "@/components/orders/order-timeline";
import { ShopEscrowLine } from "@/components/orders/escrow-line";
import { ShopRefundLine } from "@/components/orders/refund-line";
import { ShopWhatsApp } from "@/components/orders/whatsapp-contact";
import { AcceptButton } from "@/components/seller/parcels/parcel-actions";
import { Link } from "@/i18n/navigation";
import type { OrderEscrow } from "@/lib/escrow";
import { useFormat } from "@/lib/format";
import { useRefreshWithLoading, useTrackLoading } from "@/lib/loading";
import { routes } from "@/lib/navigation";
import { type OrderRefunds, refundedWhole } from "@/lib/refunds";
import { type HandoverOutcome, maskedPhone, markReady, type ParcelOutcome, pickItem } from "@/lib/seller-parcel";
import { HandoverEntry } from "./handover-entry";

const NO_REFUND: OrderRefunds = { refunds: [], shopReceivesXaf: null };

/**
 * « Préparer un colis » (story 07-07; boards Vendeur-commande and Vendeur-commande-mobile): where
 * the order stands, the books to gather ticked one by one (saved per book by the API), « Colis
 * prêt » once all are in hand, the buyer and the money. A paid order not yet accepted shows
 * « Accepter » instead of the checklist. Every write answers the parcel read again. Story 09-01:
 * a ready parcel is handed over with the reader's code (`HandoverEntry`), then reads « Remise ». Story 09-02:
 * the progress bar is the order's timeline, the same as the reader's (`OrderTimeline`). `readOnly` (a
 * suspended shop, story 10-03): the parcel without « Accepter », ticks, « Colis prêt » nor the code.
 * `children`: the order's « Litige » (story 09-04), shown under the timeline. Story 08-07: what was
 * refunded, and « Pour vous » what the shop still receives; a ready parcel refunded whole says so
 * in place of the handover.
 */
export function ParcelView({ parcel: initial, escrow = null, refunds = NO_REFUND, readOnly = false, children }: { parcel: SellerParcel; escrow?: OrderEscrow | null; refunds?: OrderRefunds; readOnly?: boolean; children?: React.ReactNode }) {
  const t = useTranslations("sellerParcel");
  const refresh = useRefreshWithLoading();
  const trackLoading = useTrackLoading();
  const [parcel, setParcel] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const pickup = parcel.mode === "CUSTOMER_PICKUP";
  const way = pickup ? "pickup" : "delivery";
  const picked = parcel.items.filter((item) => item.pickedAt).length;
  const allPicked = picked === parcel.items.length;

  function settle(outcome: ParcelOutcome) {
    if (outcome.ok) {
      setParcel(outcome.parcel);
      return true;
    }
    if (!outcome.signedOut) toast.error(t(`errors.${outcome.form ?? "failed"}`));
    // Signed out (the page asks to sign in again), gone or moved on: the page reads again.
    if (outcome.signedOut || outcome.form === "gone" || outcome.form === "notInPreparation") refresh();
    return false;
  }

  async function toggle(item: SellerParcelItem, next: boolean) {
    setBusy(item.id);
    settle(await pickItem(parcel.ref, item.id, next));
    setBusy(null);
  }

  function handedOver(outcome: HandoverOutcome) {
    if (outcome.ok) {
      setParcel(outcome.parcel);
      toast.success(t("handover.done", { ref: outcome.parcel.ref }));
      refresh();
      return;
    }
    // A wrong code, the lock or the block is said under the boxes; any other refusal as the other writes.
    if ("triesLeft" in outcome || "lockedUntil" in outcome || "blocked" in outcome) return;
    if (!outcome.signedOut) toast.error(t(`errors.${outcome.form ?? "failed"}`));
    if (outcome.signedOut || outcome.form === "gone" || outcome.form === "notReady" || outcome.form === "alreadyHandedOver") refresh();
  }

  async function ready() {
    setBusy("ready");
    if (settle(await trackLoading(markReady(parcel.ref)))) {
      toast.success(t("ready.done", { ref: parcel.ref }));
      refresh();
    }
    setBusy(null);
  }

  return (
    <div data-slot="parcel" className="pb-16">
      <header className="pt-2 desktop:pt-6">
        <p className="text-[13px] font-medium tracking-[0.08em] text-muted uppercase">
          <Link href={routes.sellerOrders} className="text-muted no-underline hover:text-ink">
            {t("crumb")}
          </Link>{" "}
          · <span className="font-mono">{parcel.ref}</span>
        </p>
        <h1 className="mt-2 font-serif text-[34px] leading-[1.05] font-normal text-ink desktop:text-[48px]">{t("heading", { name: parcel.buyer.name })}</h1>
        <p className="mt-3 text-[16px] text-ink-2">{t("summary", { count: parcel.itemCount, mode: t(`modes.${way}`) })}</p>
      </header>

      <OrderTimeline timeline={parcel.timeline} mode={parcel.mode} handedOverByAdmin={parcel.handedOverByAdmin} layout="bar" className="mt-7" />

      {/* Story 09-04: the order's « Litige », right under where it stands. */}
      {children}

      <div className="mt-8 grid gap-8 desktop:grid-cols-[minmax(0,1fr)_340px] desktop:items-start desktop:gap-11">
        <section aria-labelledby="parcel-books" className="min-w-0">
          {parcel.status === "PAID" ? (
            <div className="rounded-dialog border border-line bg-surface p-4.5 desktop:p-6">
              <h2 id="parcel-books" className="font-serif text-[26px] leading-[1.1] font-normal text-ink">
                {t("toAccept.title")}
              </h2>
              <p className="mt-2 text-[14.5px] text-ink-2">{t("toAccept.description")}</p>
              {readOnly ? null : (
                <div className="mt-4">
                  <AcceptButton orderRef={parcel.ref} />
                </div>
              )}
            </div>
          ) : (
            <>
              <h2 id="parcel-books" className="font-serif text-[26px] leading-[1.1] font-normal text-ink desktop:text-[30px]">
                {t("gather.title")}
              </h2>
              <p className="mt-2 text-[14.5px] text-ink-2">{t("gather.hint", { picked, total: parcel.items.length })}</p>
              <ul aria-label={t("gather.title")} className="mt-4 divide-y divide-line border-y border-line">
                {parcel.items.map((item) => (
                  <PickRow key={item.id} item={item} disabled={readOnly || parcel.status !== "ACCEPTED" || busy !== null} onToggle={(next) => toggle(item, next)} />
                ))}
              </ul>
              {readOnly && parcel.status === "ACCEPTED" ? null : parcel.status === "ACCEPTED" ? (
                <Button type="button" variant="ink" size="lg" className="mt-6 h-12 w-full rounded-full text-[15px] desktop:w-auto desktop:px-8" disabled={!allPicked || busy !== null} aria-busy={busy === "ready" || undefined} onClick={ready}>
                  {busy === "ready" ? t("ready.busy") : t(`ready.${way}`)}
                </Button>
              ) : parcel.status === "HANDED_OVER" ? (
                <HandedOver parcel={parcel} />
              ) : refundedWhole(refunds.refunds) ? (
                // Story 08-07: the reader has their money back, so no handover is offered.
                <output data-slot="parcel-refunded-whole" className="mt-6 block rounded-dialog border border-line bg-mist p-4.5 font-semibold text-ink">
                  {t("money.refund.whole")}
                </output>
              ) : (
                <>
                  <output className="mt-6 block rounded-dialog border border-line bg-mist p-4.5">
                    <span className="block font-semibold text-ink">{t("isReady.title")}</span>
                    <span className="mt-1 block text-[14.5px] text-ink-2">{t(`isReady.${way}`)}</span>
                  </output>
                  {!readOnly && parcel.status === "READY_FOR_HANDOVER" ? <HandoverEntry parcel={parcel} onOutcome={handedOver} /> : null}
                </>
              )}
            </>
          )}
        </section>

        <aside className="grid gap-6">
          <Buyer parcel={parcel} />
          <Money parcel={parcel} escrow={escrow} refunds={refunds} />
        </aside>
      </div>
    </div>
  );
}

/** « Remise · 16 déc. 15 h 04 »: the code checked, the moment in Douala (story 09-01); or « Remise confirmée par Binah Shelf » (story 09-03). */
function HandedOver({ parcel }: { parcel: SellerParcel }) {
  const t = useTranslations("sellerParcel.handover");
  const format = useFormat();
  const at = parcel.handedOverAt;
  return (
    <output className="mt-6 block rounded-dialog border border-line bg-ok-soft p-4.5">
      <span className="block font-semibold text-ok">
        {at
          ? t("handedOver", { day: format.dayMonth(at), time: format.clockAt(at) })
          : t("handedOverNoDate")}
      </span>
      <span className="mt-1 block text-[14.5px] text-ink-2">{parcel.handedOverByAdmin ? t("handedOverByAdmin") : t("handedOverHint")}</span>
    </output>
  );
}

function PickRow({ item, disabled, onToggle }: { item: SellerParcelItem; disabled: boolean; onToggle: (next: boolean) => void }) {
  const t = useTranslations("sellerParcel");
  const tBook = useTranslations("book");
  const format = useFormat();
  const price = format.price;
  const id = `pick-${item.id}`;
  const condition = tBook(`conditions.${item.condition}`);
  return (
    <li className="grid min-h-11 grid-cols-[auto_44px_minmax(0,1fr)_auto] items-center gap-3.5 py-3.5">
      <Checkbox id={id} className="size-5" checked={Boolean(item.pickedAt)} disabled={disabled} aria-label={t("gather.row", { title: format.copyTitle(item.title, item.language) })} onCheckedChange={(next) => onToggle(next === true)} />
      <Label htmlFor={id} className="flex aspect-[3/4] items-center justify-center overflow-hidden rounded-tile bg-mist">
        <BookCover title={item.title} author={item.author} photo={item.photoUrl ? { src: item.photoUrl, alt: "" } : undefined} className={item.photoUrl ? "w-full" : "w-[70%]"} />
      </Label>
      <Label htmlFor={id} className={cn("block min-w-0 font-normal", item.pickedAt && "text-muted")}>
        <span className={cn("block font-serif text-[19px] leading-[1.15]", item.pickedAt ? "text-muted line-through" : "text-ink")}>{item.title}</span>
        <span className="mt-0.5 block text-[13px] text-ink-2">{condition}
          {/* The language beside the condition, so the right copy leaves the shop (story 15-15). */}
          {item.language ? (
            <>
              {" · "}
              <CopyLanguage language={item.language} />
            </>
          ) : null}
          {item.shelfRef ? ` · ${item.shelfRef}` : null}</span>
      </Label>
      <span className="self-start font-mono text-[15px] whitespace-nowrap text-ink">
        {item.quantity > 1 ? `${item.quantity} × ` : ""}
        {price(item.unitPriceXaf)}
      </span>
    </li>
  );
}

function Buyer({ parcel }: { parcel: SellerParcel }) {
  const t = useTranslations("sellerParcel");
  const words = useHandoverWords();
  const { buyer } = parcel;
  const nth = t("buyer.nth", { count: buyer.nthOrder });
  return (
    <section aria-labelledby="parcel-buyer" className="rounded-dialog border border-line bg-surface p-4.5 desktop:p-6">
      <h2 id="parcel-buyer" className="text-xs font-semibold tracking-[0.12em] text-muted uppercase">
        {t("buyer.title")}
      </h2>
      <p className="mt-3 font-serif text-[22px] leading-[1.1] text-ink">{buyer.name}</p>
      <p className="mt-1 text-[14px] text-ink-2">{buyer.district ? t("buyer.place", { district: buyer.district, nth }) : nth}</p>
      {buyer.addressLine ? <p className="mt-2 text-[14px] text-ink-2">{t("buyer.address", { address: buyer.addressLine })}</p> : null}
      {buyer.landmark ? <p className="mt-1 text-[14px] text-ink-2">{t("buyer.landmark", { landmark: buyer.landmark })}</p> : null}
      {parcel.mode === "SELLER_DELIVERY" && (parcel.delay || parcel.handoverLabel) ? (
        <p className="mt-2 text-[14px] text-ink-2">{words.delay({ delay: parcel.delay, delayLabel: parcel.handoverLabel })}</p>
      ) : null}
      {parcel.mode === "CUSTOMER_PICKUP" && (parcel.pickupWindow || parcel.handoverLabel) ? (
        <p className="mt-2 text-[14px] text-ink-2">{t("buyer.pickupAt", { slot: words.slot({ pickupWindow: parcel.pickupWindow, pickupSlot: parcel.handoverLabel }) })}</p>
      ) : null}
      {buyer.phone ? (
        <div className="mt-4 grid gap-2">
          <Button asChild variant="ink" className="h-11 rounded-full text-[14px]">
            <a href={`tel:${buyer.phone}`}>{t("buyer.call", { number: maskedPhone(buyer.phone) })}</a>
          </Button>
          <ShopWhatsApp parcel={parcel} />
        </div>
      ) : (
        <ShopWhatsApp parcel={parcel} />
      )}
    </section>
  );
}

function Money({ parcel, escrow, refunds }: { parcel: SellerParcel; escrow: OrderEscrow | null; refunds: OrderRefunds }) {
  const t = useTranslations("sellerParcel");
  const price = useFormat().price;
  const { booksXaf, deliveryFeeXaf, shopFeeXaf, payoutXaf } = parcel.money;
  const pickup = parcel.mode === "CUSTOMER_PICKUP";
  // Story 08-07: after a refund, « Pour vous » is what is left, and the difference is said.
  const forYou = refunds.shopReceivesXaf ?? payoutXaf;
  return (
    <section aria-labelledby="parcel-money" className="rounded-dialog border border-line bg-surface p-4.5 desktop:p-6">
      <h2 id="parcel-money" className="text-xs font-semibold tracking-[0.12em] text-muted uppercase">
        {t("money.title")}
      </h2>
      <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-[14.5px]">
        <dt className="text-ink-2">{t("money.books")}</dt>
        <dd className="text-right font-mono text-ink">{price(booksXaf)}</dd>
        <dt className="text-ink-2">{t(`money.${pickup ? "pickup" : "delivery"}`)}</dt>
        <dd className="text-right font-mono text-ink">{price(deliveryFeeXaf)}</dd>
        {shopFeeXaf > 0 ? (
          <>
            <dt className="text-ink-2">{t("money.shopFee")}</dt>
            <dd className="text-right font-mono text-ink">− {price(shopFeeXaf)}</dd>
          </>
        ) : null}
        {forYou < payoutXaf ? (
          <>
            <dt className="text-ink-2">{t("money.refunded")}</dt>
            <dd className="text-right font-mono text-ink">− {price(payoutXaf - forYou)}</dd>
          </>
        ) : null}
        <dt className="mt-2 border-t border-line pt-3 font-semibold text-ink">{t("money.forYou")}</dt>
        <dd className="mt-2 border-t border-line pt-3 text-right font-mono text-[17px] font-semibold text-ink">{price(forYou)}</dd>
      </dl>
      <ShopRefundLine refunds={refunds.refunds} shopReceivesXaf={refunds.shopReceivesXaf} handedOver={parcel.status === "HANDED_OVER"} />
      <ShopEscrowLine escrow={escrow} />
    </section>
  );
}
