"use client";

import type { OfferHandover } from "@binah/openapi-client";
import { formatXaf } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { Overlay } from "@binah/ui/components/overlay";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";

export type ReceiveProps = {
  handover: OfferHandover;
  shop: string;
  /** City names, for a zone « Reste de Yaoundé ». */
  cityNames: Record<string, string>;
};

/**
 * « Recevoir » of an offer (story 07-03, board Livre-mobile sheet `rc`): « Livraison dès 1 000 F ·
 * Retrait gratuit », or « Retrait à la boutique » without zone; tapped, « Recevoir le livre » lists
 * every mode with its delay and price. A pause of orders today replaces it with « Commandes en
 * pause jusqu'au … ». The reader chooses at checkout (story 07-04), not here.
 */
export function Receive({ handover, shop, cityNames }: ReceiveProps) {
  const t = useTranslations("book.receive");
  const sheets = useTranslations("book.sheets");
  const format = useFormatter();
  const [open, setOpen] = useState(false);

  if (handover.pausedUntil) {
    const date = format.dateTime(new Date(`${handover.pausedUntil}T12:00:00Z`), { day: "numeric", month: "short", timeZone: "UTC" });
    return (
      <p data-slot="offer-paused" className="mt-2 text-[13.5px] font-medium text-accent-strong">
        {t("paused", { date })}
      </p>
    );
  }

  const summary =
    handover.deliveryFromXaf === null ? t("pickupOnly") : t("deliveryAndPickup", { fee: formatXaf(handover.deliveryFromXaf) });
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
        <ul data-slot="receive-modes" className="border-t border-line">
          {handover.zones.map((zone) => {
            const place = zone.restOfCity ? t("restOf", { city: cityNames[zone.city] ?? zone.city }) : zone.districts.join(", ");
            return (
              <li key={`${zone.position}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 border-b border-line py-3.5">
                <span className="min-w-0">
                  <span className="block font-medium text-ink">{t("zoneTitle", { place })}</span>
                  <span className="block text-[13px] text-muted">
                    {t(`delays.${zone.delay}`)} · {t(`carriers.${zone.carrier}`)}
                  </span>
                </span>
                <span className="font-mono whitespace-nowrap text-ink">{formatXaf(zone.feeXaf)}</span>
              </li>
            );
          })}
          <li className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 border-b border-line py-3.5">
            <span className="min-w-0">
              <span className="block font-medium text-ink">{t("pickupTitle")}</span>
              {pickupPlace ? <span className="block text-[13px] text-muted">{pickupPlace}</span> : null}
            </span>
            <span className="whitespace-nowrap text-ink">{t("free")}</span>
          </li>
        </ul>
      </Overlay>
    </>
  );
}
