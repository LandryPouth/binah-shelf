import { getTranslations } from "next-intl/server";
import { OrderSearch } from "@/components/admin/orders/order-search";
import { eyebrowClass } from "@/components/home/section-head";
import { TermsPending } from "@/components/legal/terms-pending";
import { ClientMessages } from "@/components/shell/client-messages";
import { awaitsTerms } from "@/lib/terms-page";

/**
 * « Commandes » of the desk (story 09-03): the owner opens an order by its ref, to confirm its
 * handover by hand. No data here: the order's page reads it from `@Roles('ADMIN')` (RULES.md).
 */
export default async function AdminOrdersPage() {
  if (await awaitsTerms("admin")) return <TermsPending />;
  const t = await getTranslations("adminOrders");
  return (
    <section aria-labelledby="admin-orders-title" className="flex flex-col">
      <div className="pb-7.5 desktop:pb-10">
        <p className={eyebrowClass}>{t("eyebrow")}</p>
        <h1 id="admin-orders-title" tabIndex={-1} className="mt-4 max-w-[900px] font-serif text-[clamp(32px,4vw,54px)] leading-[1.08] font-normal text-ink">
          {t("title")}
        </h1>
        <p className="mt-4 max-w-[640px] text-muted">{t("lead")}</p>
      </div>
      <ClientMessages segment="adminOrders">
        <OrderSearch />
      </ClientMessages>
    </section>
  );
}
