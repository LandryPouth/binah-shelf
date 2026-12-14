"use client";

import { EmptyState } from "@binah/ui/components/states";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useFormat } from "@/lib/format";
import { routes } from "@/lib/navigation";

/**
 * « Ma boutique » while the shop is suspended (story 10-03): since when, the owner's reason as it
 * was typed (never translated), and « Nous contacter » to the help page's contacts. « Mes livres »
 * and « Vos colis » stay readable under `SuspendedNotice`; every write answers SHOP_NOT_APPROVED
 * meanwhile, with words that say the shop is suspended.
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

/**
 * The band over « Mes livres » and « Vos colis » while the shop is suspended (story 10-03, review
 * P2): the pages stay readable, their write controls are gone, and this says why and since when.
 */
export function SuspendedNotice({ since, reason }: { since: string; reason: string }) {
  const t = useTranslations("storefront.suspended");
  const format = useFormat();
  return (
    <section data-slot="suspended-notice" aria-label={t("label")} className="mt-4 rounded-xl border border-line-strong bg-surface px-5 py-4 desktop:mt-6">
      <p className="text-[15px] font-medium text-ink">{t("notice", { date: format.dayMonth(since) })}</p>
      <p className="mt-1 text-[14px] text-ink-2" data-suspension-reason>
        {t("reason", { reason })}
      </p>
      <p className="mt-1 text-[14px] text-muted">{t("noticeBody")}</p>
      <Link href={`${routes.help}#contact`} className={cn("mt-2 inline-block rounded-sm text-[14px] font-medium text-accent underline-offset-4 hover:underline", focusRing)}>
        {t("action")}
      </Link>
    </section>
  );
}
