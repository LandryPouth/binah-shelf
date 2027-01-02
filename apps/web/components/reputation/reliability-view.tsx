import type { ReliabilityFaultView, ReliabilityView as Reliability } from "@binah/openapi-client";
import { Skeleton } from "@binah/ui/components/skeleton";
import { EmptyState, fullPageHeight } from "@binah/ui/components/states";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { ChevronLeftIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useFormat } from "@/lib/format";
import { routes } from "@/lib/navigation";

export type ReliabilitySide = "reader" | "shop";

const heading = "font-serif text-[22px] leading-[1.15] font-normal text-ink";
const textLink = cn("inline-flex min-h-11 items-center rounded-sm text-sm font-medium text-accent-strong underline underline-offset-4 hover:text-accent-deep", focusRing);

/**
 * « Ma fiabilité » and « Fiabilité de la boutique » (story 18-01), the same page for both sides: the
 * level, the orders counted, what counts against the caller, then how it is counted and how to
 * improve. Only ever the caller's own facts. Nothing to contest here (story 18-05).
 */
export function ReliabilityView({ reliability, side }: { reliability: Reliability; side: ReliabilitySide }) {
  const t = useTranslations("reliability");
  const empty = reliability.handedOver === 0 && reliability.faults.length === 0;
  return (
    <div data-slot="reliability" className="pb-16">
      <ReliabilityHeader side={side} />
      <div className="grid gap-11 desktop:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          {empty ? (
            <EmptyState art="empty" title={t("emptyTitle")} description={t("sentences.NEW")} />
          ) : (
            <>
              <div className="border-t-2 border-ink pt-5">
                <p className="font-serif text-[26px] leading-[1.1] text-ink">{t(`levels.${reliability.level}`)}</p>
                <p className="mt-2 max-w-[560px] text-[15.5px] text-ink-2">{t(`sentences.${reliability.level}`)}</p>
                <p className="mt-3 text-[15px] text-ink">{t("count", { count: reliability.handedOver })}</p>
              </div>
              <section aria-labelledby="reliability-faults" className="mt-10">
                <h2 id="reliability-faults" className={heading}>
                  {t("faults.title")}
                </h2>
                {reliability.faults.length === 0 ? (
                  <p className="mt-3 border-t border-line pt-4 text-[15px] text-ink-2">{t("faults.none")}</p>
                ) : (
                  <ul aria-labelledby="reliability-faults" className="mt-3 divide-y divide-line border-y border-line">
                    {reliability.faults.map((fault) => (
                      <FaultRow key={`${fault.kind}-${fault.orderRef ?? fault.title}-${fault.at}`} fault={fault} side={side} />
                    ))}
                  </ul>
                )}
                {reliability.moreFaults > 0 ? <p className="mt-3 text-[13px] text-muted">{t("faults.more", { count: reliability.moreFaults })}</p> : null}
              </section>
            </>
          )}
        </div>
        <div className="flex flex-col gap-9">
          <section aria-labelledby="reliability-how" className="border-t-2 border-ink pt-5">
            <h2 id="reliability-how" className={heading}>
              {t("how.title")}
            </h2>
            <ul className="mt-3 flex flex-col gap-3 text-[14.5px] leading-relaxed text-ink-2">
              <li>{t("how.handover")}</li>
              <li>{t("how.pair")}</li>
              <li>{t("how.refund")}</li>
              <li>{t("how.same")}</li>
            </ul>
          </section>
          <section aria-labelledby="reliability-improve" className="border-t border-line pt-5">
            <h2 id="reliability-improve" className={heading}>
              {t("improve.title")}
            </h2>
            <p className="mt-3 text-[14.5px] leading-relaxed text-ink-2">{t(`improve.${side}`)}</p>
          </section>
        </div>
      </div>
    </div>
  );
}

/** The way back and the page's title. */
function ReliabilityHeader({ side }: { side: ReliabilitySide }) {
  const t = useTranslations("reliability");
  const account = useTranslations("nav")("account");
  const storefront = useTranslations("sellerNav.items")("storefront");
  return (
    <header className="pb-6 desktop:pt-4 desktop:pb-9">
      <Link href={side === "reader" ? routes.account : routes.seller} className={cn("inline-flex min-h-11 items-center gap-1 rounded-sm text-[13.5px] text-muted no-underline hover:text-ink", focusRing)}>
        <ChevronLeftIcon aria-hidden="true" className="size-4" />
        {side === "reader" ? account : storefront}
      </Link>
      <h1 className="mt-2 font-serif text-[34px] leading-[1.02] font-normal text-ink desktop:text-[48px]">{side === "reader" ? t("title") : t("shopTitle")}</h1>
    </header>
  );
}

function FaultRow({ fault, side }: { fault: ReliabilityFaultView; side: ReliabilitySide }) {
  const t = useTranslations("reliability");
  const format = useFormat();
  return (
    <li className="py-4">
      <p className="text-[15px] font-semibold break-words text-ink">{t(`faults.kinds.${fault.kind}`, { title: fault.title ?? "" })}</p>
      <p className="mt-1 text-[13px] text-muted">{t("dates", { date: format.date(fault.at), until: format.date(fault.until) })}</p>
      {fault.orderRef ? (
        <Link href={`${side === "reader" ? routes.orders : routes.sellerOrders}/${encodeURIComponent(fault.orderRef)}`} aria-label={`${t("seeOrder")} ${fault.orderRef}`} className={textLink}>
          {t("seeOrder")}
        </Link>
      ) : null}
    </li>
  );
}

/** While the page reads: its shape at both widths. */
export function ReliabilityLoading({ label }: { label: string }) {
  return (
    <output data-slot="reliability-loading" className={cn("block pb-16", fullPageHeight)}>
      <span className="sr-only">{label}</span>
      <div aria-hidden="true">
        <Skeleton className="mt-3 h-4 w-28" />
        <Skeleton className="mt-4 h-10 w-3/4 max-w-100 desktop:h-12" />
        <div className="mt-8 grid gap-11 desktop:grid-cols-[minmax(0,1fr)_340px]">
          <div className="border-t-2 border-line pt-5">
            <Skeleton className="h-7 w-40" />
            <Skeleton className="mt-3 h-4 w-full max-w-100" />
            <Skeleton className="mt-8 h-16 w-full" />
            <Skeleton className="mt-3 h-16 w-full" />
          </div>
          <div className="border-t-2 border-line pt-5">
            <Skeleton className="h-6 w-44" />
            <Skeleton className="mt-3 h-24 w-full" />
          </div>
        </div>
      </div>
    </output>
  );
}
