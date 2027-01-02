"use client";

import type { DeskPayoutList, MoneyOut } from "@binah/openapi-client";
import { Button } from "@binah/ui/components/button";
import { ToggleGroup, ToggleGroupItem } from "@binah/ui/components/toggle-group";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { decidePayout, type DeskOutcome, type PayoutActionName, type PayoutFilter, readDeskPayouts, readMoneyOut, restartMoneyOut } from "@/lib/payout-desk";
import { chipClass } from "../desk-row";
import { GateBand } from "./gate-band";
import { PayoutList } from "./payout-list";

const FILTERS: readonly PayoutFilter[] = ["attention", "all"];

/**
 * « Versements aux boutiques » (story 08-19): the band, then the payouts. Every figure is the API's:
 * after each action, done or refused, both are read again.
 */
export function PayoutsPanel({ initialMoney, initialList }: { initialMoney: MoneyOut; initialList: DeskPayoutList }) {
  const t = useTranslations("adminPayouts");
  const all = useTranslations();
  const router = useRouter();
  const [money, setMoney] = useState(initialMoney);
  const [list, setList] = useState(initialList);
  const [filter, setFilter] = useState<PayoutFilter>("attention");
  const [busy, setBusy] = useState(false);
  /** The page could not be read again: what is shown may be old. */
  const [stale, setStale] = useState(false);
  /** Which read is the latest: one answered after a newer one is dropped. */
  const version = useRef(0);

  async function reread(state: PayoutFilter = filter) {
    const asked = ++version.current;
    const [gate, page] = await Promise.all([readMoneyOut(), readDeskPayouts(state)]);
    if (asked !== version.current) return;
    if (gate.ok && page.ok) {
      setStale(false);
      setMoney(gate.data);
      setList(page.data);
    } else {
      setStale(true);
      router.refresh();
    }
  }

  function show(state: PayoutFilter) {
    setFilter(state);
    // The rows of the other filter are not shown under this one while it is read.
    setList((shown) => ({ ...shown, items: [], nextCursor: null }));
    setBusy(true);
    void reread(state).finally(() => setBusy(false));
  }

  async function act(send: () => Promise<DeskOutcome>, done: string) {
    const outcome = await send();
    // `waiting`: only « Relancer » can queue a payout while nothing leaves.
    if (outcome.ok) toast.success(outcome.waiting ? t("actions.resume.doneWaiting") : done);
    else if (outcome.error === "refused") toast.error(outcome.code === "OWN_SHOP" ? t("ownShop") : all(`errors.${outcome.code}`));
    else if (outcome.error === "failed") toast.error(t("failed"));
    else if (outcome.error === "unanswered") toast.error(t("unanswered"));
    await reread();
  }

  async function older() {
    if (!list.nextCursor) return;
    setBusy(true);
    const asked = version.current;
    const answer = await readDeskPayouts(filter, list.nextCursor);
    setBusy(false);
    if (asked !== version.current) return;
    if (answer.ok) {
      setList((shown) => {
        const seen = new Set(shown.items.map((item) => item.id));
        return { ...answer.data, items: [...shown.items, ...answer.data.items.filter((item) => !seen.has(item.id))] };
      });
    } else if (answer.error === "signedOut") router.refresh();
    else toast.error(t("olderFailed"));
  }

  const decide = (id: string, action: PayoutActionName, reason: string) => void act(() => decidePayout(action, id, reason), t(`actions.${action}.done`));

  return (
    <div className="flex flex-col gap-8 desktop:gap-10">
      <GateBand money={money} onRestart={(stopId, reason) => void act(() => restartMoneyOut(stopId, reason), money.enabled ? t("band.restarted") : t("band.restartedOff"))} />

      {stale ? (
        <div className="flex flex-col items-start gap-3">
          <p role="alert" className="text-[14.5px] text-danger">
            {t("stale")}
          </p>
          <Button type="button" variant="outline" className="h-11 px-5" onClick={() => void reread()}>
            {t("reread")}
          </Button>
        </div>
      ) : null}

      <div className="flex flex-col gap-4">
        <ToggleGroup type="single" value={filter} onValueChange={(next) => next && show(next as PayoutFilter)} spacing={2} aria-label={t("filters.label")} className="flex-wrap">
          {FILTERS.map((name) => (
            <ToggleGroupItem key={name} value={name} variant="outline" className={chipClass}>
              {t(`filters.${name}`)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {busy && list.items.length === 0 ? (
          <p role="status" className="border-t-2 border-ink pt-5 text-[15px] text-muted">
            {t("loading")}
          </p>
        ) : list.items.length === 0 ? (
          // Not read, so not known to be empty: the alert above says why.
          stale ? null : <p className="border-t-2 border-ink pt-5 text-[15px] text-muted">{t(`empty.${filter}`)}</p>
        ) : (
          <PayoutList items={list.items} label={t("list")} onDecide={decide} />
        )}
        {list.nextCursor ? (
          <Button type="button" variant="outline" className="h-11 self-start px-5" disabled={busy} aria-busy={busy || undefined} onClick={() => void older()}>
            {t("older")}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
