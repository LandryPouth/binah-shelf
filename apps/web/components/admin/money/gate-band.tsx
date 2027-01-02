"use client";

import type { MoneyOut } from "@binah/openapi-client";
import { Button } from "@binah/ui/components/button";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useFormat } from "@/lib/format";
import { DeskConfirm } from "./desk-confirm";

/** The causes of a stop with their own sentence; any other is a transfer to check at MMGate. */
// `RESTORE` is written by hand after a database restore (docs/ops/backups.md, step 3).
const CAUSES = ["CEILING", "BALANCE", "DAILY_LIMIT", "AUTH", "IDENTIFICATION", "MISMATCH", "RESTORE"] as const;

/**
 * Whether money leaves the platform, why not, and « Relancer les sorties » (story 08-19). The restart
 * names the stop on screen (`stopId`): a newer one is not lifted by an old page.
 */
export function GateBand({ money, onRestart }: { money: MoneyOut; onRestart: (stopId: string | null, reason: string) => void }) {
  const t = useTranslations("adminPayouts.band");
  const format = useFormat();
  /** The stop the open dialog was opened on: the one the owner read. */
  const [asking, setAsking] = useState<{ stopId: string | null } | null>(null);
  const sentenceOf = (stopCode: string | null) => {
    const cause = CAUSES.find((code) => code === stopCode);
    return cause ? t(`causes.${cause}`, { limit: format.price(money.dailyMaxXaf) }) : t("causes.other", { code: stopCode ?? "?" });
  };
  const waiting = { count: money.queued.count, amount: format.price(money.queued.amountXaf) };
  /** Stopped with no date: the gate's line is missing (the database keeps a stop and its date together), and a restart would fail. */
  const missing = money.stopped && !money.stoppedAt;

  return (
    <div className="flex flex-col items-start gap-3 border-t border-line pt-6" data-gate={money.stopped ? "stopped" : "open"}>
      {!money.enabled ? <p className="text-[15.5px] font-medium text-ink">{t("off")}</p> : null}
      {missing ? (
        <p className="max-w-[640px] text-[15.5px] text-danger">{t("missing")}</p>
      ) : money.stopped ? (
        <>
          <p className="max-w-[640px] font-serif text-[26px] leading-tight text-ink desktop:text-[30px]">
            {t("stopped", { ...waiting, date: money.stoppedAt ? format.date(money.stoppedAt) : "", time: money.stoppedAt ? format.clockAt(money.stoppedAt) : "" })}
          </p>
          <p className="max-w-[640px] text-[15px] text-ink-2">{sentenceOf(money.stopCode)}</p>
          {money.laterStop ? (
            <>
              <p className="max-w-[640px] text-[15px] text-danger">{t("later", { date: format.date(money.laterStop.at), time: format.clockAt(money.laterStop.at) })}</p>
              <p className="max-w-[640px] text-[15px] text-ink-2">{sentenceOf(money.laterStop.code)}</p>
            </>
          ) : null}
          {money.roomAt ? <p className="max-w-[640px] text-[15px] text-danger">{t("noRoom", { at: format.dateTime(money.roomAt) })}</p> : null}
          <Button type="button" className="h-11.5 px-5.5" onClick={() => setAsking({ stopId: money.stopId })}>
            {t("restart")}
          </Button>
        </>
      ) : money.enabled ? (
        <p className="text-[15.5px] text-ink">{t("open")}</p>
      ) : null}
      {asking ? (
        <DeskConfirm
          title={t("restartTitle")}
          description={money.enabled ? t("restartWaiting", { count: money.queued.count }) : t("restartOff")}
          confirmLabel={t("restart")}
          onConfirm={(reason) => onRestart(asking.stopId, reason)}
          onClose={() => setAsking(null)}
        />
      ) : null}
    </div>
  );
}
