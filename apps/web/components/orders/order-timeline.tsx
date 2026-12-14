import type { Order } from "@binah/openapi-client";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { useFormat } from "@/lib/format";

type Timeline = Order["timeline"];
type Step = Timeline["steps"][number];

/**
 * « Où en est la commande » (story 09-02; boards Suivi and Suivi-mobile): « Payée · Acceptée ·
 * Prête · Remise », as the API's timeline says (`orderTimeline`, one rule for both pages). Each
 * step reached with its day and time in Douala, the current one marked in the accent, the later
 * ones muted with no time. The ready step follows the mode: « Prête à être livrée » / « Prête au
 * retrait ». A cancelled or expired order shows its end, never a step. Nothing while the order
 * awaits payment: the page says how long the books are held. `list`: the reader's vertical line
 * (the board's `.tl`); `bar`: the shop's four columns above its parcel (board Vendeur-commande).
 * Story 09-03: when the owner confirmed the handover by hand (`handedOverByAdmin`), its step reads
 * « Remise confirmée par Binah Shelf », never a code, on both pages.
 */
export function OrderTimeline({
  timeline,
  mode,
  handedOverByAdmin = false,
  layout = "list",
  className,
}: {
  timeline: Timeline;
  mode: Order["mode"];
  handedOverByAdmin?: boolean;
  layout?: "list" | "bar";
  className?: string;
}) {
  const t = useTranslations("orderTimeline");
  const format = useFormat();
  const when = (at: string) => `${format.dayMonth(at)} · ${format.clockAt(at)}`;
  const label = (step: Step) =>
    step.key === "READY_FOR_HANDOVER"
      ? t(`steps.READY_FOR_HANDOVER.${mode}`)
      : step.key === "HANDED_OVER" && handedOverByAdmin && step.state === "done"
        ? t("steps.HANDED_OVER_BY_ADMIN")
        : t(`steps.${step.key}`);

  if (timeline.end)
    return (
      <section aria-labelledby="order-timeline" data-slot="order-timeline" data-end={timeline.end.status} className={className}>
        <h2 id="order-timeline" className="text-xs font-semibold tracking-[0.12em] text-muted uppercase">
          {t("title")}
        </h2>
        <p className="mt-2.5 flex items-baseline justify-between gap-4 text-[14.5px]">
          <span className="font-semibold text-ink">{t(`ends.${timeline.end.status}`)}</span>
          {timeline.end.at ? <span className="font-mono text-[12.5px] whitespace-nowrap text-muted">{when(timeline.end.at)}</span> : null}
        </p>
      </section>
    );
  if (!timeline.steps.some((step) => step.state !== "upcoming")) return null;

  if (layout === "bar")
    return (
      <ol aria-label={t("title")} data-slot="order-timeline" className={cn("grid grid-cols-4 gap-2 border-t-2 border-ink pt-3", className)}>
        {timeline.steps.map((step) => (
          <li key={step.key} data-state={step.state} aria-current={step.state === "current" ? "step" : undefined} className="min-w-0">
            <span className={cn("block h-1 rounded-full", step.state === "done" ? "bg-ink" : step.state === "current" ? "bg-accent" : "bg-line")} />
            <span className={cn("mt-2 block text-[13px] leading-tight font-semibold text-pretty", step.state === "upcoming" ? "text-muted" : "text-ink")}>{label(step)}</span>
            <span className="sr-only">{t(`states.${step.state}`)}</span>
            {step.at ? <span className="mt-0.5 block font-mono text-[12px] text-muted">{when(step.at)}</span> : null}
          </li>
        ))}
      </ol>
    );

  return (
    <section aria-labelledby="order-timeline" className={className}>
      <h2 id="order-timeline" className="text-xs font-semibold tracking-[0.12em] text-muted uppercase">
        {t("title")}
      </h2>
      <ol data-slot="order-timeline" className="mt-4">
        {timeline.steps.map((step, index) => {
          const last = index === timeline.steps.length - 1;
          return (
            <li key={step.key} data-state={step.state} aria-current={step.state === "current" ? "step" : undefined} className="relative pb-5.5 pl-8.5 last:pb-0">
              {last ? null : <span aria-hidden="true" className={cn("absolute top-5 -bottom-0.5 left-2 w-0.5", step.state === "done" ? "bg-ink" : "bg-line")} />}
              <span
                aria-hidden="true"
                className={cn(
                  "absolute top-0.5 left-0 size-4.5 rounded-full",
                  step.state === "done" ? "bg-ink" : step.state === "current" ? "bg-accent ring-5 ring-accent-soft" : "bg-surface ring-2 ring-line-strong ring-inset",
                )}
              />
              <span className={cn("block text-[15px]", step.state === "upcoming" ? "text-muted" : "font-semibold text-ink")}>{label(step)}</span>
              <span className="sr-only">{t(`states.${step.state}`)}</span>
              {step.at ? <span className="block font-mono text-[12.5px] text-muted">{when(step.at)}</span> : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
