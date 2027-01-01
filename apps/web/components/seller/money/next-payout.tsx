import { doualaDay } from "@binah/shared";
import type { NextPayoutView } from "@binah/openapi-client";
import { Button } from "@binah/ui/components/button";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { unbroken, useFormat } from "@/lib/format";
import { routes } from "@/lib/navigation";

const DAY_MS = 24 * 3_600_000;
const LINE = "mt-3 max-w-[560px] text-[17px] text-ink tabular-nums";

/**
 * « Prochain versement » (story 08-06): the figure the 10:00 batch will send, or why none leaves, and
 * the last payout. The API decides the state and masks the number; this only writes it.
 */
export function NextPayout({ payout, now }: { payout: NextPayoutView; now: Date }) {
  const t = useTranslations("sellerMoney.next");
  const format = useFormat();
  const { state, last } = payout;
  // Only « owing » says a debt as a figure: nowhere else may a minus sign be lost.
  const amount = format.price(state === "OWING" ? -payout.availableXaf : payout.availableXaf);
  const number = unbroken(payout.numberMasked ?? "");
  const underWay = payout.amountXaf === null ? "" : format.price(payout.amountXaf);
  const settings = `${routes.sellerSettings}?tab=payout`;

  const line = () => {
    switch (state) {
      case "SENDING":
        return t("sending", { amount: underWay, number });
      case "WAITING":
        return t("waiting", { amount: underWay, number });
      case "CHECKING":
        return t("checking", { amount: underWay });
      case "SUSPENDED":
        return t("suspended", { amount });
      case "OWING":
        return t("owing", { amount });
      case "BELOW_MIN":
        return t("belowMin", { amount });
      case "NO_NUMBER":
        return t("noNumber", { amount });
      case "NUMBER_LATER":
        return t("numberLater", { amount, date: format.date(payout.at!), time: format.clockAt(payout.at!) });
      case "NUMBER_REFUSED":
        return t("numberRefused", { amount, number });
      case "NUMBER_PENDING":
        return t("numberPending", { amount, number });
      default:
        return t("paused", { amount });
    }
  };
  const day = (at: string) => (doualaDay(new Date(at)) === doualaDay(now) ? "today" : doualaDay(new Date(at)) === doualaDay(new Date(now.getTime() + DAY_MS)) ? "tomorrow" : "other");
  const lastLine = () => {
    if (!last) return null;
    const date = format.date(last.at);
    if (last.status === "PAID") return t("lastPaid", { amount: format.price(last.paidXaf), date });
    const back = format.price(last.amountXaf - last.paidXaf);
    return last.paidXaf > 0 ? t("lastPart", { paid: format.price(last.paidXaf), amount: back, date }) : t("lastFailed", { amount: back, date });
  };

  return (
    <section data-slot="next-payout" data-state={state} aria-labelledby="next-payout-title" className="mt-8 border-t border-line pt-6">
      <h2 id="next-payout-title" className="font-serif text-[clamp(26px,2.6vw,34px)] leading-tight font-normal text-ink">
        {t("title")}
      </h2>
      {state === "PLANNED" ? (
        <>
          <p data-slot="next-payout-amount" className="mt-4 font-serif text-[clamp(44px,6vw,72px)] leading-none text-ink tabular-nums">
            {underWay}
          </p>
          {/* Past 10:00 with today's passes still running: it may leave today, or tomorrow. */}
          <p className={LINE}>{new Date(payout.at!) <= now ? t("plannedNow", { number }) : t("planned", { day: day(payout.at!), date: format.date(payout.at!), number })}</p>
          {payout.availableXaf > payout.amountXaf! ? <p className="mt-1 max-w-[560px] text-[15px] text-ink-2 tabular-nums">{t("more", { max: underWay })}</p> : null}
          <p className="mt-1 max-w-[560px] text-[15px] text-ink-2">{t("busy")}</p>
        </>
      ) : (
        <p className={LINE}>{line()}</p>
      )}
      {/* A payout under way that left in part: the figure above is the whole of it. */}
      {payout.sentXaf > 0 ? <p className="mt-1 max-w-[560px] text-[15px] text-ink-2 tabular-nums">{t("sent", { amount: format.price(payout.sentXaf) })}</p> : null}
      {state === "NO_NUMBER" || state === "NUMBER_REFUSED" || state === "NUMBER_PENDING" ? (
        <Button asChild variant="ink" className="mt-5 h-11.5 rounded-full px-5.5 no-underline">
          <Link href={settings}>{state === "NO_NUMBER" ? t("addNumber") : t("seeNumber")}</Link>
        </Button>
      ) : null}
      {last ? <p className="mt-6 max-w-[560px] text-[14.5px] text-muted tabular-nums">{lastLine()}</p> : null}
    </section>
  );
}
