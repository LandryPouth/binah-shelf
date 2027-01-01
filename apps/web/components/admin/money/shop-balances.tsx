"use client";

import { Button } from "@binah/ui/components/button";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { sectionTitle } from "@/components/admin/money/money-view";
import { moreShops, type ShopMoneyList } from "@/lib/admin-money";
import { useFormat } from "@/lib/format";

const PARTS = [
  ["held", "heldXaf"],
  ["available", "availableXaf"],
  ["inFlight", "inFlightXaf"],
] as const;

/** Each shop's money (story 08-09): those that owe first, as the API sorts them; 50, then « Voir la suite ». */
export function ShopBalances({ initial }: { initial: ShopMoneyList }) {
  const t = useTranslations("adminMoney");
  const format = useFormat();
  const [list, setList] = useState(initial);
  // A page read again (a comparison by hand) starts the list again.
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setList(initial);
  }
  const [reading, setReading] = useState(false);
  const [failed, setFailed] = useState(false);

  async function more(after: string) {
    setReading(true);
    const next = await moreShops(after);
    setReading(false);
    setFailed(!next);
    if (next) setList((current) => ({ shops: [...current.shops, ...next.shops], nextCursor: next.nextCursor }));
  }

  return (
    <section aria-labelledby="money-shops" className="flex max-w-[760px] flex-col">
      <h2 id="money-shops" className={sectionTitle}>
        {t("shops.title")}
      </h2>
      {list.shops.length ? (
        <ul className="mt-2">
          {list.shops.map((shop) => (
            <li key={shop.storeId} className="flex flex-col gap-1 border-b border-line py-3 desktop:flex-row desktop:items-baseline desktop:justify-between desktop:gap-6">
              <span className="min-w-0 font-medium break-words text-ink">{shop.name}</span>
              <span className="flex flex-wrap gap-x-4 gap-y-1 text-ink-2 tabular-nums desktop:justify-end">
                {shop.owedXaf ? <span className="text-accent-strong">{t("shops.owes", { amount: format.price(shop.owedXaf) })}</span> : null}
                {PARTS.map(([key, field]) =>
                  shop[field] ? (
                    <span key={key} className="whitespace-nowrap">
                      {t(`shops.${key}`, { amount: format.price(shop[field]) })}
                    </span>
                  ) : null,
                )}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-muted">{t("shops.empty")}</p>
      )}
      {list.nextCursor ? (
        <Button type="button" variant="outline" className="mt-4 self-start" disabled={reading} onClick={() => more(list.nextCursor!)}>
          {t("shops.more")}
        </Button>
      ) : null}
      <p role="status" className="mt-2 text-muted">
        {failed ? t("shops.failed") : null}
      </p>
    </section>
  );
}
