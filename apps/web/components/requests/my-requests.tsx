"use client";

import type { MyRequest } from "@binah/openapi-client";
import { EmptyState } from "@binah/ui/components/states";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useFormat } from "@/lib/format";
import { RequestRow } from "./request-row";

const OWN = { own: true, supported: false, busy: false, onToggle: () => {} };

/**
 * « Mes demandes » (stories 11-01, 11-04): the reader's requests as anyone sees them, plus each
 * shop's answer « Page 237 · Très bon état · 5 500 F · En rayon » (story 11-05, over the budget said). Their own « moi aussi » count shows, never the
 * button. Signed out or none yet: an honest state, never a blank tab.
 */
export function MyRequests({ items, signedOut = false, signInHref, now }: { items: MyRequest[]; signedOut?: boolean; signInHref: string; now: Date }) {
  const t = useTranslations("requests.mine");
  const tBook = useTranslations("book");
  const tSeller = useTranslations("sellerRequests");
  const format = useFormat();
  if (signedOut)
    return (
      <EmptyState
        linkAs={Link}
        level={2}
        art="empty"
        label={t("signedOut.label")}
        title={t("signedOut.title")}
        description={t("signedOut.description")}
        actions={[{ href: signInHref, label: t("signedOut.action"), variant: "ink" }]}
      />
    );
  if (items.length === 0) return <EmptyState linkAs={Link} level={2} art="empty" label={t("empty.label")} title={t("empty.title")} description={t("empty.description")} />;
  return (
    <ul aria-label={t("title")} className="m-0 list-none p-0">
      {items.map((request) => (
        <RequestRow key={request.id} request={request} now={now} meToo={OWN} answered={request.answers.length > 0}>
          {request.answers.length > 0 ? (
            <ul className="mt-3 flex list-none flex-col gap-1 p-0">
              {request.answers.map((answer) => (
                <li key={`${answer.shopName}-${answer.answeredAt}`} className="text-[14.5px] font-medium text-accent-strong">
                  {/* Story 11-05: the condition and when it can be had; an answer of before has neither (11-01). */}
                  {answer.condition && answer.availability
                    ? t("answer", {
                        shop: answer.shopName,
                        condition: tBook(`conditions.${answer.condition}`),
                        price: format.price(answer.priceXaf),
                        availability: tSeller(`availabilities.${answer.availability}`),
                      })
                    : t("found", { shop: answer.shopName, price: format.price(answer.priceXaf) })}
                  {answer.overBudget ? <span className="ml-2 text-[13px] font-normal text-muted">· {t("overBudget")}</span> : null}
                </li>
              ))}
            </ul>
          ) : null}
        </RequestRow>
      ))}
    </ul>
  );
}
