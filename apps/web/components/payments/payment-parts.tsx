"use client";

import { Button } from "@binah/ui/components/button";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Link } from "@/i18n/navigation";
import { routes } from "@/lib/navigation";

/** What the screens of the payment's page share (stories 08-01 and 08-02). */

export const titleClass = "mt-4.5 font-serif text-[40px] leading-[1.02] text-balance text-ink desktop:text-[56px]";
export const textClass = "mt-4 max-w-[520px] text-[16px] text-ink-2 desktop:text-[17px]";

export type StepState = "done" | "current" | "upcoming";

/** The board's `.tl`: the same vertical line as the order's timeline (`OrderTimeline`), over the payment's steps. */
export function Steps({ steps, label, className }: { steps: Array<{ key: string; state: StepState; label: string; hint?: string }>; label?: string; className?: string }) {
  const t = useTranslations("orderTimeline");
  return (
    <ol aria-label={label} className={className}>
      {steps.map((step, index) => (
        <li key={step.key} data-state={step.state} aria-current={step.state === "current" ? "step" : undefined} className="relative pb-5.5 pl-8.5 last:pb-0">
          {index === steps.length - 1 ? null : <span aria-hidden="true" className={cn("absolute top-5 -bottom-0.5 left-2 w-0.5", step.state === "done" ? "bg-ink" : "bg-line")} />}
          <span
            aria-hidden="true"
            className={cn(
              "absolute top-0.5 left-0 size-4.5 rounded-full",
              step.state === "done" ? "bg-ink" : step.state === "current" ? "bg-accent ring-5 ring-accent-soft motion-safe:animate-pulse" : "bg-surface ring-2 ring-line-strong ring-inset",
            )}
          />
          <span className={cn("block text-[15px]", step.state === "upcoming" ? "text-muted" : "font-semibold text-ink")}>{step.label}</span>
          <span className="sr-only">{t(`states.${step.state}`)}</span>
          {step.hint ? <span className="block text-[13.5px] text-muted">{step.hint}</span> : null}
        </li>
      ))}
    </ol>
  );
}

/** « 12:41 » and what happens then. */
export function Clock({ seconds, hint, slot }: { seconds: number; hint: string; slot: string }) {
  const t = useTranslations("orders.payment");
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return (
    <p data-slot={slot} className="mt-4.5 flex max-w-[480px] items-baseline gap-3.5 border-t border-line pt-4.5">
      {/* Off for a screen reader's live region: said when read, not every second. */}
      <span role="timer" aria-live="off" aria-label={t("countdown", { minutes, seconds: rest })} className="font-mono text-[44px] leading-none tracking-[-0.03em] text-ink">
        {`${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`}
      </span>
      <span className="text-[13.5px] text-muted">{hint}</span>
    </p>
  );
}

/** « Vérifier maintenant » and the way back to the order, where nothing is to be done but wait. */
export function CheckAgain({ orderRef, onRead }: { orderRef: string; onRead: () => Promise<void> }) {
  const t = useTranslations("orders.payment");
  const [busy, setBusy] = useState(false);
  return (
    <div className="mt-6.5 flex flex-wrap gap-3">
      <Button
        type="button"
        variant="ink"
        className="h-11.5 px-5.5"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void onRead().finally(() => setBusy(false));
        }}
      >
        {t("checking.again")}
      </Button>
      <Button asChild variant="outline" className="h-11.5 px-5.5">
        <Link href={`${routes.orders}/${orderRef}`}>{t("backToOrder")}</Link>
      </Button>
    </div>
  );
}
