"use client";

import type { OfferHandover } from "@binah/openapi-client";

import { Button } from "@binah/ui/components/button";
import { Overlay } from "@binah/ui/components/overlay";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { gridSpansCities } from "@/lib/checkout";
import { useFormat } from "@/lib/format";

export type ReceiveProps = {
  handover: OfferHandover;
  shop: string;
  /** City names, for a zone « Reste de Yaoundé ». */
  cityNames: Record<string, string>;
};

/**
 * « Recevoir » of an offer (story 07-03, board Livre-mobile sheet `rc`): « Livraison dès 1 000 F ·
 * Retrait gratuit », or « Retrait à la boutique » without zone; tapped, « Recevoir le livre » shows
 * the two modes (story 07-08): « Livraison » with the price of each district (« Bastos · Demain ·
 * 1 000 F », then « Autres quartiers de Yaoundé · 2 000 F »), and « Retrait à la boutique ». The
 * shop delivers itself: no carrier is named. A pause of orders today replaces it with « Commandes
 * en pause jusqu'au … ». The reader chooses at checkout (story 07-04), not here.
 */
export function Receive({ handover, shop, cityNames }: ReceiveProps) {
  const format = useFormat();
  const t = useTranslations("book.receive");
  const sheets = useTranslations("book.sheets");
  const [open, setOpen] = useState(false);
  const id = useId();
  const { grid } = handover;
  const manyCities = gridSpansCities(grid);

  if (handover.pausedUntil) {
    const date = format.calendarDay(handover.pausedUntil);
    return (
      <p data-slot="offer-paused" className="mt-2 text-[13.5px] font-medium text-accent-strong">
        {t("paused", { date })}
      </p>
    );
  }

  const summary =
    handover.deliveryFromXaf === null
      ? t("pickupOnly")
      : handover.deliveryFromXaf === 0
        ? t("deliveryFreeAndPickup")
        : t("deliveryAndPickup", { fee: format.price(handover.deliveryFromXaf) });
  // A district delivered for nothing reads « Gratuit », as at checkout, never « 0 F » (review round 1).
  const fee = (feeXaf: number) => (feeXaf === 0 ? t("free") : format.price(feeXaf));
  const pickupPlace = [handover.pickupAddress, handover.pickupNote].filter(Boolean).join(" · ");

  return (
    <>
      <Button
        variant="bare"
        type="button"
        data-slot="offer-receive"
        aria-label={`${t("label")} : ${summary}. ${t("open", { shop })}`}
        onClick={() => setOpen(true)}
        className={cn("mt-1.5 inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-left text-[13.5px] desktop:min-h-9", focusRing)}
      >
        <span className="text-muted">{t("label")}</span>
        <span className="font-medium text-ink">{summary}</span>
        <span aria-hidden="true" className="ml-0.5 size-1.5 rotate-45 border-t-[1.5px] border-r-[1.5px] border-muted" />
      </Button>

      <Overlay
        open={open}
        onOpenChange={setOpen}
        title={t("title")}
        description={t("description", { shop })}
        closeLabel={sheets("close")}
      >
        <div data-slot="receive-modes" className="flex flex-col gap-5">
          {grid.districts.length || grid.rests.length ? (
            <section aria-labelledby={`${id}-delivery`}>
              <h3 id={`${id}-delivery`} className="mb-1 text-[13px] font-medium tracking-wide text-muted uppercase">
                {t("deliveryTitle")}
              </h3>
              <ul data-slot="receive-grid" className="border-t border-line">
                {grid.districts.map((price) => (
                  <PriceRow
                    key={`${price.city}-${price.district}`}
                    place={manyCities ? t("districtInCity", { district: price.district, city: cityNames[price.city] ?? price.city }) : price.district}
                    delay={t(`delays.${price.delay}`)}
                    fee={fee(price.feeXaf)}
                  />
                ))}
                {grid.rests.map((rest) => {
                  const city = cityNames[rest.city] ?? rest.city;
                  return (
                    <PriceRow
                      key={`rest-${rest.city}`}
                      place={grid.districts.some((d) => d.city === rest.city) ? t("otherDistricts", { city }) : t("allDistricts", { city })}
                      delay={t(`delays.${rest.delay}`)}
                      fee={fee(rest.feeXaf)}
                    />
                  );
                })}
              </ul>
            </section>
          ) : null}
          <section aria-labelledby={`${id}-pickup`}>
            <h3 id={`${id}-pickup`} className="mb-1 text-[13px] font-medium tracking-wide text-muted uppercase">
              {t("pickupTitle")}
            </h3>
            <ul className="border-t border-line">
              <li className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 border-b border-line py-3.5">
                <span className="min-w-0">
                  <span className="block font-medium text-ink">{t("pickupTitle")}</span>
                  {pickupPlace ? <span className="block text-[13px] text-muted">{pickupPlace}</span> : null}
                </span>
                <span className="whitespace-nowrap text-ink">{t("free")}</span>
              </li>
            </ul>
          </section>
        </div>
      </Overlay>
    </>
  );
}

/** One price of the grid: « Bastos » / « Demain » / « 1 000 F ». */
function PriceRow({ place, delay, fee }: { place: string; delay: string; fee: string }) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 border-b border-line py-3.5">
      <span className="min-w-0">
        <span className="block font-medium text-ink">{place}</span>
        <span className="block text-[13px] text-muted">{delay}</span>
      </span>
      <span className="font-mono whitespace-nowrap text-ink">{fee}</span>
    </li>
  );
}
