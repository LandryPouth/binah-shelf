import type { Order } from "@binah/openapi-client";
import { BookCover } from "@binah/ui/components/book-cover";
import { cn } from "@binah/ui/lib/utils";
import { ChevronLeftIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { eyebrowClass } from "@/components/home/section-head";
import { HandedOverLine, HandoverCode } from "@/components/orders/handover-code";
import { OrderActions } from "@/components/orders/order-actions";
import { OrderStatus } from "@/components/orders/order-status";
import { ReaderWhatsApp } from "@/components/orders/whatsapp-contact";
import { Link } from "@/i18n/navigation";
import { useFormat } from "@/lib/format";
import { routes } from "@/lib/navigation";
import { doualaTime } from "@/lib/orders";

/**
 * One order (story 07-01, completed by 07-05): its ref and status with its history, the books as
 * bought (the order's snapshot, never the copies read back), the total, when the hold ends, and how
 * it is handed over as frozen at the checkout (story 07-04: delivery or pickup, never who delivers
 * (owner's decision of 12/12/2026), its fee, the address or the pickup slot). While it awaits
 * payment, « Annuler la commande »; once ended unpaid, « Remettre dans le panier » (`OrderActions`).
 * Payment is epic 08. Story 09-01: « Votre code de remise » while ready, « Remise le … » after.
 */
export function OrderView({ order, readerName }: { order: Order; readerName: string }) {
  const format = useFormat();
  const t = useTranslations("orders");
  const tBook = useTranslations("book");
  const pending = order.status === "PENDING_PAYMENT";
  return (
    <article data-slot="order" className="pb-24">
      <header className="pb-5 desktop:pb-[30px]">
        <Link href={routes.orders} className="inline-flex items-center gap-1 text-[13.5px] text-muted no-underline hover:text-ink">
          <ChevronLeftIcon aria-hidden="true" className="size-4" />
          {t("back")}
        </Link>
        <p className={cn(eyebrowClass, "mt-4")}>{t("eyebrow")}</p>
        <h1 className="mt-3 font-serif text-[34px] leading-[1.02] text-ink desktop:text-[48px]">{t("title", { ref: order.ref })}</h1>
        <OrderStatus order={order} className="mt-3" />
        <HandedOverLine order={order} day={order.handedOverAt ? format.dayMonth(order.handedOverAt) : ""} time={order.handedOverAt ? doualaTime(order.handedOverAt, format.locale) : ""} />
        <ReaderWhatsApp order={order} readerName={order.handover?.recipientName || readerName} className="mt-3.5" />
        <HandoverCode order={order} />
        {pending ? (
          <div data-slot="order-hold" className="mt-3.5 max-w-[560px] text-base text-ink-2">
            {order.handover ? <p className="font-semibold text-ink">{t("created")}</p> : null}
            <p>{t("held", { time: doualaTime(order.holdExpiresAt, format.locale) })}</p>
          </div>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-2.5 empty:hidden">
          <OrderActions order={order} />
        </div>
      </header>

      <div className="grid gap-8 desktop:grid-cols-[minmax(0,1fr)_340px] desktop:items-start desktop:gap-11">
        <section aria-labelledby="order-books" className="min-w-0 rounded-dialog border border-line bg-surface p-4.5 desktop:p-6">
          <h2 id="order-books" className="font-semibold text-ink">
            {order.store.name} <span className="font-normal text-muted">· {order.store.district}</span>
          </h2>
          <ul aria-label={t("books")} className="mt-2 divide-y divide-line">
            {order.items.map((item, index) => (
              <li key={`${item.listingId ?? "gone"}-${index}`} className="grid grid-cols-[56px_minmax(0,1fr)_auto] gap-3.5 py-4">
                <span className="flex aspect-[3/4] items-center justify-center overflow-hidden rounded-tile bg-mist">
                  <BookCover
                    title={item.title}
                    author={item.author}
                    photo={item.photoUrl ? { src: item.photoUrl, alt: "" } : undefined}
                    className={item.photoUrl ? "w-full" : "w-[70%]"}
                  />
                </span>
                <span className="min-w-0">
                  <span className="block font-serif text-[20px] leading-[1.1] text-ink">{item.title}</span>
                  <span className="block text-[13px] text-muted">{item.author}</span>
                  <span className="mt-1.5 block text-[12.5px] text-ink-2">
                    {tBook(`conditions.${item.condition}`)} · {t("quantity", { count: item.quantity })}
                  </span>
                </span>
                <span className="self-start font-mono text-[17px] whitespace-nowrap text-ink">{format.price(item.unitPriceXaf * item.quantity)}</span>
              </li>
            ))}
          </ul>
        </section>

        <aside aria-labelledby="order-summary" className="rounded-dialog border border-line bg-surface p-4.5 desktop:p-6">
          <h2 id="order-summary" className="text-xs font-semibold tracking-[0.12em] text-muted uppercase">
            {t("summary")}
          </h2>
          <dl className="mt-3 text-[14.5px]">
            <Line label={t("booksTotal")} value={format.price(order.booksXaf)} />
            <Line label={t(`modes.${order.mode}`)} value={order.deliveryFeeXaf === 0 ? t("free") : format.price(order.deliveryFeeXaf)} />
            <Line label={t("total")} value={format.price(order.totalXaf)} strong />
          </dl>
          <Handover order={order} />
          <History order={order} />
        </aside>
      </div>
    </article>
  );
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-4 py-2.5", strong ? "" : "border-b border-line")}>
      <dt className={strong ? "font-semibold text-ink" : "text-ink-2"}>{label}</dt>
      <dd className={cn("font-mono text-ink", strong && "text-[22px]")}>{value}</dd>
    </div>
  );
}

type OrderHandover = NonNullable<Order["handover"]>;

/**
 * The handover's words in the page's language (story 12-08), from the facts the order keeps: the
 * zone (districts are proper nouns; « Rest of Yaoundé » for a city's rest, as it was sold), the
 * delay (worded for an order read later: « Next-day delivery », never « Tomorrow »), the
 * pickup half-day. A fact the migration could not read from an old label is null: that label,
 * frozen in French at the checkout, is shown as it is.
 */
function useHandoverWords() {
  const t = useTranslations("orders");
  const format = useFormat();
  return {
    zone: (h: OrderHandover) => (h.restOfCity ? t("restOf", { city: t(`cities.${h.restOfCity}`) }) : (h.zoneLabel ?? "")),
    delay: (h: OrderHandover) => (h.delay ? t(`delays.${h.delay}`) : (h.delayLabel ?? "")),
    slot: (h: OrderHandover) =>
      h.pickupWindow
        ? t("slot", {
            day: t(`weekdays.${String(h.pickupWindow.weekday) as "1"}`),
            date: format.calendarDay(h.pickupWindow.day),
            hours: format.clockRange(h.pickupWindow.from, h.pickupWindow.to),
          })
        : (h.pickupSlot ?? ""),
  };
}

/** « Suivi »: the order's statuses, oldest first, each with its day and time in Douala (story 07-05). */
function History({ order }: { order: Order }) {
  const t = useTranslations("orders");
  const format = useFormat();
  if (order.history.length === 0) return null;
  return (
    <section aria-labelledby="order-history" className="mt-5 border-t border-line pt-4">
      <h2 id="order-history" className="text-xs font-semibold tracking-[0.12em] text-muted uppercase">
        {t("history.title")}
      </h2>
      <ol data-slot="order-history" className="mt-2.5 space-y-2 text-[13.5px]">
        {order.history.map((step, index) => (
          <li key={`${step.to}-${index}`} className="flex items-baseline justify-between gap-4">
            <span className="text-ink-2">{step.from === null ? t("history.created") : t(`history.${step.to}`)}</span>
            <span className="font-mono text-[12.5px] whitespace-nowrap text-muted">
              {format.dayMonth(step.at)} · {doualaTime(step.at, format.locale)}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Where the books go: the frozen address or pickup slot (story 07-04), or the shop's address for an order of 07-01. */
function Handover({ order }: { order: Order }) {
  const t = useTranslations("orders");
  const words = useHandoverWords();
  const handover = order.handover;
  if (!handover)
    return (
      <p data-slot="order-pickup" className="mt-3 text-[13.5px] text-ink-2">
        {order.store.address ? t("pickupAt", { address: order.store.address }) : t("pickupAtShop", { shop: order.store.name })}
      </p>
    );
  if (order.mode === "CUSTOMER_PICKUP")
    return (
      <p data-slot="order-pickup" className="mt-3 text-[13.5px] text-ink-2">
        {t("pickupSlot", { slot: words.slot(handover), address: handover.pickupAddress ?? "" })}
      </p>
    );
  return (
    <div data-slot="order-delivery" className="mt-3 text-[13.5px] text-ink-2">
      <p>{t("deliveryTo", { zone: words.zone(handover), delay: words.delay(handover) })}</p>
      <p>{t("address", { name: handover.recipientName, line: handover.addressLine ?? "", district: handover.district ?? "" })}</p>
      {handover.landmark ? <p>{t("landmark", { landmark: handover.landmark })}</p> : null}
    </div>
  );
}
