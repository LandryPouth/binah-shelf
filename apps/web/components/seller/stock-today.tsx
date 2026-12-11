import type { StockSummary } from "@binah/openapi-client";
import { Skeleton } from "@binah/ui/components/skeleton";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { visitorApi } from "@/lib/api";
import { filterHref } from "@/lib/my-books";
import { routes } from "@/lib/navigation";
import { getStockSummary } from "@/lib/seller-stock-server";

/** The line's type: the board's `.today` serif, a step under the page's title. */
const lineClass = "mt-5 max-w-[1100px] font-serif text-[clamp(24px,2.8vw,38px)] leading-[1.12] font-normal text-ink";
const linkClass = cn("rounded-sm text-accent-strong underline decoration-2 underline-offset-[6px] hover:text-accent-deep", focusRing);

/**
 * « Aujourd'hui, 2 livres sont presque épuisés. » (story 05-04, board Vendeur-vitrine, its stock
 * part only: parcels and readers' requests are epics 07 and 11). Its link opens « Mes livres »
 * filtered on « Stock bas ». Nothing when no book is low; a quiet line when the counts failed.
 */
export function StockTodayLine({ summary }: { summary: StockSummary | null }) {
  const t = useTranslations("stockAlerts");
  const lowBooks = filterHref(routes.sellerBooks, "stock-bas");
  if (!summary)
    return (
      <p data-slot="stock-today" data-state="failed" className="mt-5 text-[14.5px] text-muted">
        {t("todayFailed")}{" "}
        <Link href={routes.sellerBooks} className={cn("rounded-sm text-accent-strong underline-offset-4 hover:underline", focusRing)}>
          {t("todayRetry")}
        </Link>
      </p>
    );
  if (summary.low === 0) return null;
  return (
    <p data-slot="stock-today" className={lineClass}>
      {t.rich("today", {
        count: summary.low,
        link: (chunks) => (
          // Named with its context for a list of links, its visible words included (review P3-5).
          <Link href={lowBooks} aria-label={t("todayLink", { count: summary.low })} className={linkClass}>
            {chunks}
          </Link>
        ),
      })}
    </p>
  );
}

/** While the counts load: the line's place, said to a screen reader. */
export function StockTodayLoading() {
  const t = useTranslations("stockAlerts");
  return (
    <output data-slot="stock-today" data-state="loading" className="mt-5 block">
      <Skeleton className="h-9 w-full max-w-[640px]" />
      <span className="sr-only">{t("todayLoading")}</span>
    </output>
  );
}

/** The counts read with the visitor's cookies (`@Roles('SELLER')`, RULES.md), then the line. */
export async function StockToday() {
  const summary = await getStockSummary(await visitorApi());
  return <StockTodayLine summary={summary} />;
}
