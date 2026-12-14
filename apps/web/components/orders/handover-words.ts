import type { Order } from "@binah/openapi-client";
import { useTranslations } from "next-intl";
import { useFormat } from "@/lib/format";

type OrderHandover = NonNullable<Order["handover"]>;

/**
 * The handover's words in the page's language (story 12-08), from the facts the order keeps: the
 * zone (districts are proper nouns; « Rest of Yaoundé » for a city's rest, as it was sold), the
 * delay (worded for an order read later: « Next-day delivery », never « Tomorrow »), the
 * pickup half-day. A fact the migration could not read from an old label is null: that label,
 * frozen in French at the checkout, is shown as it is. The reader's order and, since story 16-04,
 * the seller's pages (which name the same facts) read them here.
 */
export function useHandoverWords() {
  const t = useTranslations("orders");
  const format = useFormat();
  return {
    zone: (h: Pick<OrderHandover, "restOfCity" | "zoneLabel">) => (h.restOfCity ? t("restOf", { city: t(`cities.${h.restOfCity}`) }) : (h.zoneLabel ?? "")),
    delay: (h: Pick<OrderHandover, "delay" | "delayLabel">) => (h.delay ? t(`delays.${h.delay}`) : (h.delayLabel ?? "")),
    slot: (h: Pick<OrderHandover, "pickupWindow" | "pickupSlot">) =>
      h.pickupWindow
        ? t("slot", {
            day: t(`weekdays.${String(h.pickupWindow.weekday) as "1"}`),
            date: format.calendarDay(h.pickupWindow.day),
            hours: format.clockRange(h.pickupWindow.from, h.pickupWindow.to),
          })
        : (h.pickupSlot ?? ""),
  };
}
