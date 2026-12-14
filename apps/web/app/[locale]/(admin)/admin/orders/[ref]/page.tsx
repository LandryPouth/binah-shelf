import { getTranslations } from "next-intl/server";
import { OrderSearch } from "@/components/admin/orders/order-search";
import { OwnerOrderView } from "@/components/admin/orders/owner-order";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { eyebrowClass } from "@/components/home/section-head";
import { ClientMessages } from "@/components/shell/client-messages";
import { getOwnerOrder } from "@/lib/admin-orders";
import { visitorApi } from "@/lib/api";
import { routes } from "@/lib/navigation";

/**
 * `/admin/orders/BNH-…` (story 09-03): one order for the owner, from `@Roles('ADMIN')` with the
 * visitor's cookies (the layout's gate is UX only, RULES.md), and « Confirmer la remise » while it
 * is ready. An unknown ref says so under the search, which stays to type another.
 */
export default async function AdminOrderPage({ params }: { params: Promise<{ ref: string }> }) {
  const ref = decodeURIComponent((await params).ref).toUpperCase();
  const read = await getOwnerOrder(await visitorApi(), ref);
  if (read.kind === "signedOut") return <SessionRefresh next={`${routes.adminOrders}/${ref}`} />;
  // Not an admin: the layout shows « réservé » in place of this page.
  if (read.kind === "forbidden") return null;
  const t = await getTranslations("adminOrders");
  return (
    <section aria-labelledby="admin-orders-title" className="flex flex-col">
      <div className="pb-7.5 desktop:pb-10">
        <p className={eyebrowClass}>{t("eyebrow")}</p>
        <h1 id="admin-orders-title" tabIndex={-1} className="mt-4 max-w-[900px] font-serif text-[clamp(32px,4vw,54px)] leading-[1.08] font-normal text-ink">
          {t("title")}
        </h1>
      </div>
      <ClientMessages segment="adminOrders">
        <OrderSearch initial={ref} />
        {read.kind === "ready" ? (
          <OwnerOrderView order={read.order} />
        ) : (
          <output className="mt-8 block max-w-[640px] text-[15px] text-ink-2">{t("missing", { ref })}</output>
        )}
      </ClientMessages>
    </section>
  );
}
