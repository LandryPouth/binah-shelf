import type { MyRequest } from "@binah/openapi-client";
import { REQUEST_RULES } from "@binah/shared";
import { EmptyState } from "@binah/ui/components/states";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useFormat } from "@/lib/format";

/**
 * « Mes demandes » (story 11-01): one row per request, « En recherche » until a shop answers, then
 * « Trouvé chez Page 237 · 5 500 F » for each answer. Signed out or none yet: an honest state, never
 * a blank section.
 */
export function MyRequests({ items, signedOut = false, signInHref }: { items: MyRequest[]; signedOut?: boolean; signInHref: string }) {
  const t = useTranslations("requests.mine");
  const tCity = useTranslations("search.filters");
  const format = useFormat();
  return (
    <section aria-labelledby="my-requests" className="mt-14">
      <h2 id="my-requests" className="flex items-baseline gap-3.5 border-b-2 border-ink pb-3.5 font-serif text-[30px] leading-none font-normal text-ink desktop:text-[38px]">
        {t("title")} {items.length ? <small className="font-mono text-[13px] font-medium text-muted">{items.length}</small> : null}
      </h2>
      {signedOut ? (
        <EmptyState
          linkAs={Link}
          level={2}
          art="empty"
          label={t("signedOut.label")}
          title={t("signedOut.title")}
          description={t("signedOut.description")}
          actions={[{ href: signInHref, label: t("signedOut.action"), variant: "ink" }]}
        />
      ) : items.length === 0 ? (
        <EmptyState linkAs={Link} level={2} art="empty" label={t("empty.label")} title={t("empty.title")} description={t("empty.description")} />
      ) : (
        <ul className="m-0 list-none p-0">
          {items.map((request) => (
            <li key={request.id} data-slot="my-request" className="grid gap-2 border-b border-line px-1 py-5 desktop:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] desktop:items-center desktop:gap-6">
              <span className="min-w-0">
                <span className="block truncate font-serif text-[22px] leading-[1.1] text-ink">{request.title}</span>
                <span className="mt-1 block text-[13px] text-muted">{t("meta", { city: tCity(`cities.${request.city}`), date: format.date(request.createdAt) })}</span>
              </span>
              {request.answers.length === 0 ? (
                <span className="text-[14px] font-medium text-muted">{t("searching")}</span>
              ) : (
                <ul className="m-0 flex list-none flex-col gap-1 p-0">
                  {request.answers.map((answer) => (
                    <li key={`${answer.shopName}-${answer.answeredAt}`} className={cn("text-[14.5px] font-medium text-accent-strong")}>
                      {t("found", { shop: answer.shopName, price: format.price(answer.priceXaf) })}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-[13px] text-muted">{t("lifetime", { days: REQUEST_RULES.lifetimeDays })}</p>
    </section>
  );
}
