import { getTranslations } from "next-intl/server";
import { CompareNow } from "@/components/admin/money/compare-now";
import { Comparisons, Totals } from "@/components/admin/money/money-view";
import { ShopBalances } from "@/components/admin/money/shop-balances";
import { eyebrowClass } from "@/components/home/section-head";
import { TermsPending } from "@/components/legal/terms-pending";
import { ClientMessages } from "@/components/shell/client-messages";
import { Link } from "@/i18n/navigation";
import { getMoney } from "@/lib/admin-money";
import { visitorApi } from "@/lib/api";
import { routes } from "@/lib/navigation";
import { awaitsTerms } from "@/lib/terms-page";

/**
 * « Argent » of the desk (story 08-09): the comparison of the ledger with MMGate's balance, what is
 * held, owed and earned, and each shop's money. Everything comes from `@Roles('ADMIN')` routes with
 * the visitor's cookies: the layout's gate is UX only (RULES.md). No money moves from here.
 */
export default async function AdminMoneyPage() {
  if (await awaitsTerms("admin")) return <TermsPending />;
  const read = await getMoney(await visitorApi());
  // Refused: the layout shows the 404 or the code screen in place of this page (story 10-07).
  if (read.kind === "refused") return null;
  const t = await getTranslations("adminMoney");
  return (
    <section aria-labelledby="money-title" className="flex flex-col">
      <div className="pb-7.5 desktop:pb-10">
        <p className={eyebrowClass}>{t("eyebrow")}</p>
        <h1 id="money-title" tabIndex={-1} className="mt-4 max-w-[900px] font-serif text-[clamp(32px,4vw,54px)] leading-[1.08] font-normal text-ink">
          {t("title")}
        </h1>
        {/* What MMGate took and what the owner withdrew are written on their own page (story 08-16); what leaves for the shops is decided on another (story 08-19). */}
        <p className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
          <Link href={routes.adminMoneyPayouts} className="text-accent-strong underline decoration-2 underline-offset-[6px] hover:text-accent-deep">
            {t("payouts")}
          </Link>
          <Link href={routes.adminMoneyEntries} className="text-accent-strong underline decoration-2 underline-offset-[6px] hover:text-accent-deep">
            {t("entries")}
          </Link>
        </p>
      </div>
      <ClientMessages segment="adminMoney">
        <div className="flex flex-col gap-10">
          <div className="flex flex-col gap-4">
            <Comparisons view={read.view} />
            <CompareNow />
          </div>
          <Totals view={read.view} />
          <ShopBalances initial={read.shops} />
        </div>
      </ClientMessages>
    </section>
  );
}
