"use client";

import type { SellerRequest, SellerRequestCounts } from "@binah/openapi-client";
import { AlertOverlay } from "@binah/ui/components/alert-overlay";
import { Button, buttonVariants } from "@binah/ui/components/button";
import { ScrollArea } from "@binah/ui/components/scroll-area";
import { Tabs, TabsList, TabsTrigger } from "@binah/ui/components/tabs";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { Link, useRouter } from "@/i18n/navigation";
import { errorText } from "@/lib/api-errors";
import { useFormat } from "@/lib/format";
import { putOnSaleHref, reportRequest } from "@/lib/requests";
import type { SellerRequestTab } from "@/lib/requests-server";
import { routes } from "@/lib/navigation";

const TABS: SellerRequestTab[] = ["popular", "mine-shelves", "school", "answered"];
const COUNT_KEY = { popular: "popular", "mine-shelves": "mineShelves", school: "school", answered: "answered" } as const;

/**
 * The tabs of « Demandes » (story 11-05, board Vendeur-demandes): « Les plus demandés », « Dans mes
 * rayons · N », « Scolaire », « Mes réponses · N ». A tab is the page's `?tab=`: the server reads it.
 */
export function SellerRequestTabs({ tab, counts }: { tab: SellerRequestTab; counts: SellerRequestCounts }) {
  const t = useTranslations("sellerRequests");
  const router = useRouter();
  return (
    <Tabs value={tab} onValueChange={(value) => router.replace(value === "popular" ? routes.sellerRequests : `${routes.sellerRequests}?tab=${value}`, { scroll: false })}>
      {/* Four tabs overflow a phone: they scroll sideways, the bar flush on the list's edge. */}
      <ScrollArea orientation="horizontal" className="mt-7 w-full">
        <TabsList variant="line" aria-label={t("tabs.label")} className="h-auto w-max justify-start gap-1 p-0">
          {TABS.map((name) => (
            <TabsTrigger key={name} value={name} className="h-11 flex-none px-3.5 text-[14px] text-muted data-active:text-ink">
              {t(`tabs.${name}`, { count: counts[COUNT_KEY[name]] })}
            </TabsTrigger>
          ))}
        </TabsList>
      </ScrollArea>
    </Tabs>
  );
}

/**
 * « Ce que les lecteurs n'ont pas trouvé » (stories 11-01, 11-05, 11-09, boards Vendeur-demandes and
 * Vendeur-demandes-mobile): rows, never cards, under a 2 px ink rule. Never the reader: the API
 * sends only what the request asks for.
 */
export function SellerRequests({ items, report = reportRequest }: { items: SellerRequest[]; report?: typeof reportRequest }) {
  const t = useTranslations("sellerRequests");
  return (
    <ul aria-label={t("listLabel")} className="m-0 mt-4 list-none border-t-2 border-ink p-0">
      {items.map((request) => (
        <RequestRow key={request.id} request={request} report={report} />
      ))}
    </ul>
  );
}

/**
 * One request: « Demandé N fois » (story 11-09: the request and every « moi aussi »), the title as
 * typed, what the reader accepts, and « Je l'ai », which opens the studio on a copy to put on sale
 * for it; publishing that copy answers the request. Once answered: « Répondu · 5 500 F ».
 */
function RequestRow({ request, report }: { request: SellerRequest; report: typeof reportRequest }) {
  const t = useTranslations("sellerRequests");
  const tAll = useTranslations();
  const tForm = useTranslations("requests.form");
  const format = useFormat();
  const router = useRouter();
  // Reported already (story 11-05 review): the list says so, the button stays « Signalée » after a reload.
  const [reported, setReported] = useState(request.reportedByMe);
  const [confirmingReport, setConfirmingReport] = useState(false);
  // « Je l'ai » opens the studio on the server (a draft is made): said at once, and a second tap does nothing (review 11-09).
  const [opening, setOpening] = useState(false);

  async function signal() {
    const outcome = await report(request.id);
    if (outcome.ok) {
      setReported(true);
      toast.success(t("reported"));
      return;
    }
    if (outcome.error === "signedOut") return router.refresh();
    toast.error(outcome.error === "rateLimited" ? tAll("states.rateLimited") : errorText(tAll, outcome.failure));
  }

  // The shop's answer on record: its copy's price (11-09), else the price of an answer of before.
  const price = request.myAnswer?.priceXaf ?? request.myPriceXaf;
  // An answer of before 11-09 (a price, no copy) may still put its copy on sale for the request.
  const byCopy = request.myAnswer?.copyId != null;
  // « Vous l'avez déjà eu en rayon » is the shelf history: not while the shop's own copy answers it now.
  const hadIt = request.onMyShelves && !byCopy;
  const byline = [request.author, request.details].filter(Boolean).join(" · ");
  return (
    <li data-slot="seller-request" className="border-b border-line py-5 desktop:py-6">
      <div className="grid grid-cols-[62px_minmax(0,1fr)] gap-x-3.5 gap-y-3 desktop:grid-cols-[90px_minmax(0,1fr)_170px_150px] desktop:items-start desktop:gap-x-7">
        <p data-slot="demand" className="m-0 flex flex-col font-mono text-[11px] leading-none tracking-[0.06em] text-muted uppercase">
          {t.rich("demanded", {
            count: request.readers,
            n: (chunks) => <span className="my-1 font-serif text-[40px] tracking-normal text-ink normal-case desktop:text-[56px]">{chunks}</span>,
          })}
        </p>
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <h2 className="m-0 font-serif text-[23px] leading-[1.1] font-normal text-ink desktop:text-[28px]">{request.title}</h2>
            {/* Beside the heading, never in its name (review 11-09). */}
            {hadIt ? (
              <span data-slot="shelf-dot" className="inline-block size-[9px] translate-y-[-4px] rounded-full bg-ok">
                <span className="sr-only">{t("hadIt")}</span>
              </span>
            ) : null}
            {request.found ? (
              <span data-slot="found" className="inline-flex h-6 items-center rounded-full bg-ok-soft px-2.5 text-[12px] font-semibold text-ok">
                {t("found")}
              </span>
            ) : null}
          </div>
          {byline ? <p className="mt-1 text-[14px] text-muted">{byline}</p> : null}
          <p className="mt-1 text-[13px] text-muted">
            {t("asked", { date: format.date(request.createdAt) })}
            {request.school ? ` · ${t("school")}` : null}
          </p>
        </div>
        <div className="col-start-2 text-[13.5px] text-ink-2 desktop:col-start-auto">
          <p className="m-0">{tForm(`conditions.${request.acceptedCondition}`)}</p>
        </div>
        <div className="col-span-2 flex flex-wrap items-center gap-2 desktop:col-span-1 desktop:flex-col desktop:items-stretch">
          {request.answeredByMe ? (
            <p data-slot="answered" className="m-0 text-[14px] font-medium text-ok">
              {price != null ? t("answeredAt", { price: format.price(price) }) : t("answered")}
            </p>
          ) : null}
          {!request.answeredByMe || !byCopy ? (
            <Link
              href={putOnSaleHref(request)}
              aria-disabled={opening || undefined}
              onClick={(event) => {
                if (opening) event.preventDefault();
                setOpening(true);
              }}
              className={buttonVariants({ variant: "ink", className: cn("h-11 px-5 text-[14px]", opening && "pointer-events-none opacity-70") })}
            >
              {opening ? t("opening") : request.answeredByMe ? t("putOnSale") : t("have")}
            </Link>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            disabled={reported}
            className={cn("h-11 px-3 text-[13px] text-muted", focusRing)}
            onClick={() => setConfirmingReport(true)}
          >
            {reported ? t("reportDone") : t("report")}
          </Button>
          <AlertOverlay
            open={confirmingReport}
            onOpenChange={setConfirmingReport}
            title={t("reportConfirm.title", { title: request.title })}
            description={t("reportConfirm.description")}
            cancelLabel={t("cancel")}
            confirmLabel={t("report")}
            onConfirm={() => void signal()}
          />
        </div>
      </div>
    </li>
  );
}
