import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { LateOrderList } from "@/lib/escrow";
import { useFormat } from "@/lib/format";
import { routes } from "@/lib/navigation";

/**
 * « Payées, pas encore remises » of the guichet's « Commandes » (story 08-13): the orders paid 7
 * days ago and not handed over, the oldest first as the API sends them, each opening its order.
 * Their money stays held. No section when there is none.
 */
export function LateOrders({ list }: { list: LateOrderList }) {
  const t = useTranslations("adminOrders.late");
  const format = useFormat();
  if (list.total === 0) return null;
  const more = list.total - list.orders.length;
  return (
    <section data-slot="late-orders" aria-labelledby="late-orders-title" className="mt-12">
      <h2 id="late-orders-title" className="font-serif text-[26px] leading-[1.1] font-normal text-ink desktop:text-[30px]">
        {t("title")}
      </h2>
      <p className="mt-2 max-w-[640px] text-muted">{t("lead")}</p>
      <ul className="mt-4 border-t border-line">
        {list.orders.map((order) => (
          <li key={order.ref} className="border-b border-line">
            <Link
              href={`${routes.adminOrders}/${order.ref}`}
              className={cn("grid gap-1 rounded-sm px-1 py-4 text-ink no-underline hover:bg-mist desktop:grid-cols-[150px_minmax(0,1fr)_auto] desktop:items-baseline desktop:gap-6", focusRing)}
            >
              <span className="font-mono text-[14px] whitespace-nowrap">{order.ref}</span>
              <span className="min-w-0 font-semibold break-words">{order.shopName}</span>
              <span className="text-[14px] text-ink-2">
                {t("paid", { date: format.date(order.paidAt), amount: format.price(order.heldXaf) })}
                {order.disputeOpen ? <span className="font-semibold text-accent-strong"> · {t("disputeOpen")}</span> : null}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {more > 0 ? <p className="mt-3 text-[13.5px] text-muted">{t("more", { count: more })}</p> : null}
    </section>
  );
}
