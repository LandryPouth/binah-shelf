"use client";

import type { SellerParcel, SellerParcelItem } from "@binah/openapi-client";
import { BookCover } from "@binah/ui/components/book-cover";
import { Button } from "@binah/ui/components/button";
import { Checkbox } from "@binah/ui/components/checkbox";
import { Label } from "@binah/ui/components/label";
import { cn } from "@binah/ui/lib/utils";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { useHandoverWords } from "@/components/orders/handover-words";
import { ShopWhatsApp } from "@/components/orders/whatsapp-contact";
import { AcceptButton } from "@/components/seller/parcels/parcel-actions";
import { Link } from "@/i18n/navigation";
import { useFormat } from "@/lib/format";
import { useRefreshWithLoading, useTrackLoading } from "@/lib/loading";
import { routes } from "@/lib/navigation";
import { type HandoverOutcome, maskedPhone, markReady, type ParcelOutcome, parcelSteps, pickItem } from "@/lib/seller-parcel";
import { HandoverEntry } from "./handover-entry";

const DOUALA = "Africa/Douala";

/**
 * « Préparer un colis » (story 07-07; boards Vendeur-commande and Vendeur-commande-mobile): where
 * the order stands, the books to gather ticked one by one (saved per book by the API), « Colis
 * prêt » once all are in hand, the buyer and the money. A paid order not yet accepted shows
 * « Accepter » instead of the checklist. Every write answers the parcel read again. Story 09-01:
 * a ready parcel is handed over with the reader's code (`HandoverEntry`), then reads « Remise ». `readOnly` (a
 * suspended shop, story 10-03): the parcel without « Accepter », ticks, « Colis prêt » nor the code.
 */
export function ParcelView({ parcel: initial, readOnly = false }: { parcel: SellerParcel; readOnly?: boolean }) {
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

      <Steps parcel={parcel} />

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
          <Money parcel={parcel} />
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

function Steps({ parcel }: { parcel: SellerParcel }) {
  const t = useTranslations("sellerParcel");
  const format = useFormatter();
  const steps = parcelSteps(parcel);
  return (
    <ol aria-label={t("progress")} className="mt-7 grid grid-cols-4 gap-2 border-t-2 border-ink pt-3">
      {steps.map((step) => (
        <li key={step.key} aria-current={step.state === "now" ? "step" : undefined} className="min-w-0">
          <span className={cn("block h-1 rounded-full", step.state === "done" ? "bg-ink" : step.state === "now" ? "bg-accent" : "bg-line")} />
          <span className={cn("mt-2 block text-[13px] font-semibold", step.state === "next" ? "text-muted" : "text-ink")}>{/* The last step names Binah Shelf when the owner confirmed it, never a code (review 1, P3). */}
            {step.key === "handover" && parcel.handedOverByAdmin ? t("steps.handoverByAdmin") : t(`steps.${step.key}`)}
          </span>
          <span className="block text-[12px] text-muted">
            {step.at ? format.dateTime(new Date(step.at), { timeZone: DOUALA, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : step.state === "done" ? "" : t(`stepState.${step.state}`)}
          </span>
        </li>
      ))}
    </ol>
  );
}

function PickRow({ item, disabled, onToggle }: { item: SellerParcelItem; disabled: boolean; onToggle: (next: boolean) => void }) {
  const t = useTranslations("sellerParcel");
  const tBook = useTranslations("book");
  const price = useFormat().price;
  const id = `pick-${item.id}`;
  const condition = tBook(`conditions.${item.condition}`);
  return (
    <li className="grid min-h-11 grid-cols-[auto_44px_minmax(0,1fr)_auto] items-center gap-3.5 py-3.5">
      <Checkbox id={id} className="size-5" checked={Boolean(item.pickedAt)} disabled={disabled} aria-label={t("gather.row", { title: item.title })} onCheckedChange={(next) => onToggle(next === true)} />
      <Label htmlFor={id} className="flex aspect-[3/4] items-center justify-center overflow-hidden rounded-tile bg-mist">
        <BookCover title={item.title} author={item.author} photo={item.photoUrl ? { src: item.photoUrl, alt: "" } : undefined} className={item.photoUrl ? "w-full" : "w-[70%]"} />
      </Label>
      <Label htmlFor={id} className={cn("block min-w-0 font-normal", item.pickedAt && "text-muted")}>
        <span className={cn("block font-serif text-[19px] leading-[1.15]", item.pickedAt ? "text-muted line-through" : "text-ink")}>{item.title}</span>
        <span className="mt-0.5 block text-[13px] text-ink-2">{item.shelfRef ? t("gather.shelf", { condition, shelf: item.shelfRef }) : condition}</span>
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

function Money({ parcel }: { parcel: SellerParcel }) {
  const t = useTranslations("sellerParcel");
  const format = useFormatter();
  const price = useFormat().price;
  const { booksXaf, deliveryFeeXaf, commissionRateBps, commissionXaf, payoutXaf } = parcel.money;
  const pickup = parcel.mode === "CUSTOMER_PICKUP";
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
        {commissionRateBps === null || commissionXaf === null || payoutXaf === null ? (
          <dt className="col-span-2 text-muted">{t("money.noRate")}</dt>
        ) : (
          <>
            <dt className="text-ink-2">{t("money.commission", { rate: format.number(commissionRateBps / 10_000, { style: "percent", maximumFractionDigits: 2 }) })}</dt>
            <dd className="text-right font-mono text-ink">− {price(commissionXaf)}</dd>
            <dt className="mt-2 border-t border-line pt-3 font-semibold text-ink">{t("money.forYou")}</dt>
            <dd className="mt-2 border-t border-line pt-3 text-right font-mono text-[17px] font-semibold text-ink">{price(payoutXaf)}</dd>
          </>
        )}
      </dl>
    </section>
  );
}
