import { getTranslations } from "next-intl/server";
import { LateOrders } from "@/components/admin/orders/late-orders";
import { OrderSearch } from "@/components/admin/orders/order-search";
import { eyebrowClass } from "@/components/home/section-head";
import { TermsPending } from "@/components/legal/terms-pending";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { getLateOrders } from "@/lib/escrow";
import { awaitsTerms } from "@/lib/terms-page";

/**
 * « Commandes » of the desk (story 09-03): the owner opens an order by its ref, to confirm its
 * handover by hand. Story 08-13: under the search, the orders paid 7 days ago and not handed over,
 * read from `@Roles('ADMIN')` with the visitor's cookies, as the order's page is (RULES.md).
 */
export default async function AdminOrdersPage() {
  if (await awaitsTerms("admin")) return <TermsPending />;
  // Refused: the layout shows the 404 or the code screen in place of this page (story 10-07).
  const late = await getLateOrders(await visitorApi());
  if (late.kind === "refused") return null;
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
      {late.kind === "ready" ? <LateOrders list={late.list} /> : null}
    </section>
  );
}
