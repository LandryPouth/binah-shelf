"use client";

import { EmptyState } from "@binah/ui/components/states";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useFormat } from "@/lib/format";
import { routes } from "@/lib/navigation";

/**
 * « Ma boutique » while the shop is suspended (story 10-03): since when, the owner's reason as it
 * was typed (never translated), and « Nous contacter » to the help page's contacts. Reads stay
 * open elsewhere (« Mes livres », orders); every write answers SHOP_NOT_APPROVED meanwhile.
 */
export function SuspendedState({ since, reason }: { since: string; reason: string }) {
  const t = useTranslations("storefront.suspended");
  const format = useFormat();
  return (
    <EmptyState
      linkAs={Link}
      level={1}
      label={t("label")}
      title={t("title", { date: format.dayMonth(since) })}
      description={
        <>
          <span className="block" data-suspension-reason>
            {t("reason", { reason })}
          </span>
          <span className="mt-2 block text-muted">{t("after")}</span>
        </>
      }
      actions={[{ href: `${routes.help}#contact`, label: t("action"), variant: "ink" }]}
    />
  );
}
