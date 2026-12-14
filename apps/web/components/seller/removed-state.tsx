"use client";

import type { ListingRemoval } from "@binah/openapi-client";
import { EmptyState } from "@binah/ui/components/states";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useFormat } from "@/lib/format";
import { routes } from "@/lib/navigation";

/**
 * A copy the owner removed (story 10-04), opened from « Mes livres »: « Retiré par Binah Shelf »,
 * the book's title (a seller may have several copies removed: review 10-04 round 1, browser pass), when, the owner's reason as he typed it (never translated), and « Nous contacter » to the help
 * page's contacts. No form: every write on it answers 409 LISTING_REMOVED.
 */
export function RemovedState({ title, removal }: { title: string; removal: ListingRemoval | null }) {
  const t = useTranslations("myBooks.removed");
  const format = useFormat();
  return (
    <EmptyState
      linkAs={Link}
      level={1}
      label={t("label")}
      title={t("title", { title })}
      description={
        <>
          {removal ? (
            <span className="block" data-removal-reason>
              {t("reason", { reason: removal.reason })}
            </span>
          ) : null}
          {removal ? <span className="mt-1 block text-muted">{t("since", { date: format.dayMonth(removal.removedAt) })}</span> : null}
          <span className="mt-2 block text-muted">{t("after")}</span>
        </>
      }
      actions={[
        { href: `${routes.help}#contact`, label: t("action"), variant: "ink" },
        { href: routes.sellerBooks, label: t("back"), variant: "line" },
      ]}
    />
  );
}
