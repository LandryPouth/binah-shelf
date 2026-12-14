"use client";

import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";

/** A row of board Admin-guichet (`.q`): kind and wait, what it is, what is checked, the actions; one column on a phone. */
export const rowClass = "grid grid-cols-[minmax(0,1fr)] gap-3 border-b border-line px-1 py-5 wide:grid-cols-[150px_minmax(0,1fr)_190px_210px] wide:items-center wide:gap-6";
export const kindClass = "font-mono text-[11.5px] font-medium tracking-[0.05em] uppercase";
export const actionClass = "h-11 px-4 text-[14px]";
/** A chip of the board (`.chip`, `.chip.on`): outlined, ink when chosen (the queue's filters, the journal's kinds). */
export const chipClass =
  "h-11 rounded-full border-line bg-surface px-4 text-[14px] font-medium text-ink-2 data-[state=on]:border-ink data-[state=on]:bg-ink data-[state=on]:text-paper data-[state=on]:hover:bg-ink data-[state=on]:hover:text-paper";
/** Past a day, the wait is shown in the accent: it is late (board: « depuis 31 h »). */
const LATE_MS = 24 * 60 * 60 * 1000;

/** « depuis 31 h »: minutes under an hour, hours under three days, then days. */
export function useWait(now: number) {
  const t = useTranslations("adminDesk.wait");
  return (since: string | null) => {
    const ms = Math.max(0, now - (since ? Date.parse(since) : now));
    const minutes = Math.floor(ms / 60_000);
    if (minutes < 60) return { label: t("minutes", { count: minutes }), late: false };
    const hours = Math.floor(minutes / 60);
    if (hours < 72) return { label: t("hours", { count: hours }), late: ms > LATE_MS };
    return { label: t("days", { count: Math.floor(hours / 24) }), late: true };
  };
}

export type Wait = { label: string; late: boolean };

export function KindAndWait({ kind, wait, className }: { kind: string; wait: Wait; className: string }) {
  return (
    <span>
      <span className={cn(kindClass, className)}>{kind}</span>
      <span className={cn("mt-1.5 block font-mono text-[13px] font-medium", wait.late ? "text-accent-strong" : "text-muted")}>{wait.label}</span>
    </span>
  );
}
