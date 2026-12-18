"use client";

import type { OwnerDisputeList } from "@binah/openapi-client";
import { Button } from "@binah/ui/components/button";
import { EmptyState } from "@binah/ui/components/states";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useFormat } from "@/lib/format";
import { routes } from "@/lib/navigation";
import { actionClass, KindAndWait, rowClass, useWait } from "../desk-row";

/**
 * « Litiges » of the guichet (story 09-05), in the desk's row layout (board Admin-guichet): who sent it
 * to Binah Shelf and since when (late past a day), the order's ref and shop, the reason, the last thing
 * said (its first 140 characters), when it was opened, « Ouvrir ». Oldest escalation first (the API's order).
 */
export function DisputeQueue({ list, now }: { list: OwnerDisputeList; now: number }) {
  const t = useTranslations("adminDisputes");
  const tDisputes = useTranslations("disputes");
  const format = useFormat();
  const wait = useWait(now);

  if (list.items.length === 0)
    return <EmptyState art="empty" label={t("empty.label")} title={t("empty.title")} description={t("empty.description")} className="border-t-2 border-ink" />;

  return (
    <>
      <ul aria-label={t("list")} className="border-t-2 border-ink">
        {list.items.map((row) => {
          const last = row.lastMessage;
          return (
            <li key={row.id} className={rowClass}>
              <KindAndWait kind={t(`row.escalatedBy.${row.escalatedBy}`)} wait={wait(row.escalatedAt)} className="text-accent-strong" />
              <span className="min-w-0">
                <span className="block text-[15.5px] text-ink">
                  <span className="font-mono">{row.orderRef}</span> · {row.storeName}
                </span>
                <span className="mt-0.5 block text-[14px] font-medium text-ink-2">{tDisputes(`reasons.${row.reason}`)}</span>
                {last ? (
                  <span className="mt-1 block text-[13.5px] break-words text-muted">
                    <b className="font-semibold text-ink-2">{t(`row.last.${last.side}`)}</b> {last.text ? `« ${last.text} »` : t(`row.noText.${last.kind}`)}
                  </span>
                ) : null}
              </span>
              <span className="font-mono text-[12.5px] text-muted">{t("row.age", { day: format.dayMonth(row.openedAt) })}</span>
              <span className="flex wide:justify-end">
                <Button asChild variant="outline" className={actionClass}>
                  <Link href={`${routes.adminDisputes}/${row.id}`} aria-label={t("row.open", { ref: row.orderRef })}>
                    {t("row.action")}
                  </Link>
                </Button>
              </span>
            </li>
          );
        })}
      </ul>
      {list.total > list.items.length ? <p className="mt-4 text-[14px] text-muted">{t("more", { shown: list.items.length, total: list.total })}</p> : null}
    </>
  );
}
