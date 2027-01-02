import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@binah/ui/components/accordion";
import { useTranslations } from "next-intl";
import { feesXaf, type MoneyRun, type MoneyView, moneyFailure, underWay } from "@/lib/admin-money";
import { useFormat } from "@/lib/format";

export const sectionTitle = "font-mono text-[11.5px] font-medium tracking-[0.05em] text-muted uppercase";

/** A label and its figure, one line, a rule under it. */
export function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line py-3">
      <dt className="text-ink-2">{label}</dt>
      <dd className="text-right font-medium whitespace-nowrap text-ink tabular-nums">{value}</dd>
    </div>
  );
}

const DETAIL = [
  ["solde", "soldeXaf"],
  ["ledger", "cashXaf"],
  ["paidNotBooked", "paidNotBookedXaf"],
  ["out", "inFlightOutXaf"],
  ["in", "inFlightInXaf"],
  ["fees", "feeMaxXaf"],
] as const;

const GAPS = ["unbooked", "stray", "payouts"] as const;

/** The money under way a gap may hold, said apart: under `FEES` it is outside the figure, under `DRIFT` inside it. */
function UnderWay({ run }: { run: MoneyRun }) {
  const t = useTranslations("adminMoney");
  const format = useFormat();
  const way = run.verdict === "FEES" || run.verdict === "DRIFT" ? underWay(run) : null;
  if (!way) return null;
  return <p className="mt-2 text-ink">{t(`run.underWay.${run.verdict === "FEES" ? "fees" : way.direction}`, { amount: format.price(way.amountXaf) })}</p>;
}

type RunProps = {
  run: MoneyRun;
  when: "night" | "byHand";
  lastComparedAt: string | null;
  /** Under a night with no answer: the gap the last answered comparison saw, which the silence does not take away. */
  kept?: MoneyRun | null;
};

/** One comparison in a sentence, its gaps, and its figures on tap. */
function Run({ run, when, lastComparedAt, kept }: RunProps) {
  const t = useTranslations("adminMoney");
  const format = useFormat();
  const date = format.dateTime(run.at);
  const difference = run.differenceXaf ?? 0;
  // « Cette nuit » is said of the last night due only: an older one reads as any comparison.
  const told = run.stale ? "byHand" : when;
  const sentence = (() => {
    switch (run.verdict) {
      case "MATCH":
        return t("run.match", { when: told, amount: format.price(run.soldeXaf ?? 0) });
      case "IN_FLIGHT":
        return t("run.inFlight", { when: told, amount: format.price(Math.abs(difference)) });
      case "FEES":
        return t("run.fees", { when: told, apart: underWay(run) ? "some" : "none", amount: format.price(feesXaf(run)) });
      case "DRIFT":
        return t("run.drift", { direction: difference > 0 ? "more" : "less", amount: format.price(Math.abs(difference)) });
      default:
        return t("run.failed", {
          when: told,
          failure: moneyFailure(run.failure),
          last: lastComparedAt ? "some" : "none",
          date: lastComparedAt ? format.dateTime(lastComparedAt) : "",
        });
    }
  })();
  const trouble = run.verdict === "DRIFT" || GAPS.some((gap) => run[gap] > 0);
  return (
    <div className="flex max-w-[760px] flex-col">
      <p className={sectionTitle}>{t(`run.${when}`, { date })}</p>
      {run.stale ? <p className="mt-2 text-accent-strong">{t("run.stale", { date })}</p> : null}
      <p className={`mt-2 font-serif text-[22px] leading-snug ${trouble ? "text-accent-strong" : "text-ink"}`}>{sentence}</p>
      {kept ? (
        <p className="mt-2 text-accent-strong">
          {t("run.kept", {
            date: format.dateTime(kept.at),
            direction: (kept.differenceXaf ?? 0) > 0 ? "more" : "less",
            amount: format.price(Math.abs(kept.differenceXaf ?? 0)),
          })}
        </p>
      ) : null}
      <UnderWay run={run} />
      {kept ? <UnderWay run={kept} /> : null}
      {GAPS.map((gap) =>
        run[gap] > 0 ? (
          <p key={gap} className="mt-2 text-ink">
            {t(`gaps.${gap}`, { count: run[gap] })}
          </p>
        ) : null,
      )}
      {run.verdict ? (
        <Accordion type="single" collapsible className="mt-2">
          <AccordionItem value="detail">
            <AccordionTrigger>{t("detail.open")}</AccordionTrigger>
            <AccordionContent>
              <dl>
                {DETAIL.map(([key, field]) => (
                  <Figure key={key} label={t(`detail.${key}`)} value={format.price(run[field] ?? 0)} />
                ))}
              </dl>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      ) : null}
    </div>
  );
}

/** The night's comparison, and the one by hand when newer. */
export function Comparisons({ view }: { view: MoneyView }) {
  const t = useTranslations("adminMoney");
  // A comparison by hand that answered since says what stands now: it replaces the kept gap.
  const kept = !view.byHand?.verdict && view.answeredNight?.verdict === "DRIFT" ? view.answeredNight : null;
  return (
    <div className="flex flex-col gap-6">
      {view.simulated ? <p className="text-muted">{t("simulated")}</p> : null}
      {view.night ? <Run run={view.night} when="night" lastComparedAt={view.lastComparedAt} kept={kept} /> : null}
      {view.byHand ? <Run run={view.byHand} when="byHand" lastComparedAt={view.lastComparedAt} /> : null}
      {view.night || view.byHand ? null : <p className="text-ink">{t("run.none")}</p>}
    </div>
  );
}

/** The totals: held, available, our fees and « À vous » always; the others only once there is money in them. */
const TOTALS = [
  ["held", "heldXaf", true],
  ["setAside", "setAsideXaf", false],
  ["available", "availableXaf", true],
  ["owed", "owedByShopsXaf", false],
  ["inFlight", "inFlightXaf", false],
  ["refunds", "refundsXaf", false],
  ["revenue", "revenueXaf", true],
  ["providerFees", "providerFeesXaf", false],
  ["withdrawn", "withdrawnXaf", false],
  ["yours", "yoursXaf", true],
] as const;

const COUNTS = ["sendingsWaiting", "operationsToCheck", "latePayments"] as const;

export function Totals({ view }: { view: MoneyView }) {
  const t = useTranslations("adminMoney");
  const format = useFormat();
  const counted = COUNTS.filter((count) => view.counts[count] > 0);
  return (
    <>
      <section aria-labelledby="money-totals" className="flex max-w-[640px] flex-col">
        <h2 id="money-totals" className={sectionTitle}>
          {t("totals.title")}
        </h2>
        <dl className="mt-2">
          {TOTALS.map(([key, field, always]) => (always || view.totals[field] !== 0 ? <Figure key={key} label={t(`totals.${key}`)} value={format.price(view.totals[field])} /> : null))}
        </dl>
      </section>
      {counted.length ? (
        <ul className="flex flex-col gap-1 text-ink">
          {counted.map((count) => (
            <li key={count}>{t(`counts.${count}`, { count: view.counts[count] })}</li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
