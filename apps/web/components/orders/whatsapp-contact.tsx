import type { Order, SellerParcel } from "@binah/openapi-client";
import { CONTACT_OPEN_STATUSES, whatsAppLink } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";

/*
 * WhatsApp between the reader and the shop (story 11-08, owner 12/12/2026: no chat in Binah, the
 * conversation opens on the person's own WhatsApp once the shop has accepted). The API alone
 * decides whether a number is given (`contactOpen`); these rows only draw what it gave. The
 * message is written in the language of the person who taps, who can edit it before sending.
 */

/** « Aïcha » of « Aïcha N. »: the first word of a name, how both messages greet. */
export function firstNameOf(name: string): string {
  return name.trim().split(/\s+/)[0] ?? "";
}

const linkClass = "h-11 rounded-full text-[14px]";

/**
 * The reader's order page, under the status: « Écrire à Page 237 sur WhatsApp » once accepted, a
 * line saying when it opens while paid, nothing otherwise. `readerName`: who taps (the order's
 * recipient, else the account's name for an order without one).
 */
export function ReaderWhatsApp({ order, readerName, className }: { order: Order; readerName: string; className?: string }) {
  const t = useTranslations("orderContact");
  if (order.contact) {
    const values = { shop: order.store.name, firstName: firstNameOf(readerName), ref: order.ref };
    const message = order.mode === "CUSTOMER_PICKUP" ? t("readerPickup", values) : t("readerDelivery", values);
    return (
      <div data-slot="order-whatsapp" className={cn("max-w-[560px]", className)}>
        <Button asChild variant="outline" className={linkClass}>
          <a href={whatsAppLink(order.contact.whatsapp, message)} target="_blank" rel="noopener noreferrer">
            {t("readerButton", { shop: order.store.name })}
          </a>
        </Button>
        <p className="mt-2 text-[13.5px] text-muted">{t("readerHint")}</p>
      </div>
    );
  }
  if (order.status === "PAID")
    return (
      <p data-slot="order-whatsapp" className={cn("max-w-[560px] text-[13.5px] text-muted", className)}>
        {t("readerWait")}
      </p>
    );
  return null;
}

/**
 * The shop's buyer block: « Écrire à Mireille sur WhatsApp » beside « Appeler » once accepted
 * (the buyer's phone given), the line saying when it shows while paid. An accepted order with no
 * phone (story 07-01) draws nothing.
 */
export function ShopWhatsApp({ parcel }: { parcel: SellerParcel }) {
  const t = useTranslations("orderContact");
  const firstName = firstNameOf(parcel.buyer.name);
  if (!CONTACT_OPEN_STATUSES.includes(parcel.status)) return <p className="mt-4 text-[13.5px] text-muted">{t("shopWait", { firstName })}</p>;
  if (!parcel.buyer.phone) return null;
  const pickup = parcel.mode === "CUSTOMER_PICKUP";
  const message = pickup
    ? t("shopPickup", { firstName, shop: parcel.shopName, ref: parcel.ref, pickupAddress: parcel.pickupAddress ?? "" })
    : t("shopDelivery", { firstName, shop: parcel.shopName, ref: parcel.ref });
  return (
    <Button asChild variant="outline" className={linkClass}>
      <a href={whatsAppLink(parcel.buyer.phone, message)} target="_blank" rel="noopener noreferrer">
        {t("shopButton", { firstName })}
      </a>
    </Button>
  );
}
