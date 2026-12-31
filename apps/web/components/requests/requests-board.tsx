"use client";

import type { PublicRequest, PublicRequests, SupportedRequest } from "@binah/openapi-client";
import { REQUEST_RULES } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { ScrollArea } from "@binah/ui/components/scroll-area";
import { EmptyState, ErrorState } from "@binah/ui/components/states";
import { Tabs, TabsList, TabsTrigger } from "@binah/ui/components/tabs";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { Link } from "@/i18n/navigation";
import { errorText } from "@/lib/api-errors";
import { routes } from "@/lib/navigation";
import { useOverlays } from "@/lib/overlays";
import { fetchRequests, type PublicRequestTab, setSupport } from "@/lib/requests";
import type { MyRequestsBoard } from "@/lib/requests-server";
import { FoundBook, MyRequests } from "./my-requests";
import { RequestRow } from "./request-row";

export type RequestsTab = PublicRequestTab | "mine";
const TABS: RequestsTab[] = ["popular", "recent", "found", "mine"];

type Page = { items: PublicRequest[]; nextCursor: string | null };

export type RequestsBoardProps = {
  /** « Les plus demandés », first page, read by the page. */
  popular: PublicRequests;
  /** The reader's own requests, their open ones' ids, the requests they support and the open ones' ids; null signed out. */
  mine: MyRequestsBoard | null;
  signInHref: string;
  /** No « Mes demandes » tab: the reader's own requests were not read (terms to accept, story 13-03). */
  hideMine?: boolean;
  /** The page's clock, so « il y a 2 h » reads the same on the server and in the browser. */
  now: string;
  fetchPage?: typeof fetchRequests;
  toggle?: typeof setSupport;
};

/**
 * The requests of « On cherche… » (story 11-04, board Demande): the tabs « Les plus demandés »,
 * « Récentes », « Trouvés · N » and « Mes demandes · N », each paged by « Voir la suite », and
 * « moi aussi » on each row (signed out: the sign-in modal). A tab is read once, when first opened;
 * a tap updates its row everywhere it shows. Never a blank tab.
 */
export function RequestsBoard({ popular, mine, signInHref, hideMine = false, now, fetchPage = fetchRequests, toggle = setSupport }: RequestsBoardProps) {
  const t = useTranslations("requests.list");
  const tAll = useTranslations();
  const { openModal } = useOverlays();
  const clock = new Date(now);
  const [tab, setTab] = useState<RequestsTab>("popular");
  const [pages, setPages] = useState<Partial<Record<PublicRequestTab, Page>>>({ popular: { items: popular.items, nextCursor: popular.nextCursor } });
  const [foundCount, setFoundCount] = useState(popular.counts.found);
  const [supported, setSupported] = useState(() => new Set(mine?.supportedIds ?? []));
  // A refresh of the page (a request posted, a sign-in) brings new ids: they replace the taps'.
  const [readIds, setReadIds] = useState(mine?.supportedIds);
  if (mine?.supportedIds !== readIds) {
    setReadIds(mine?.supportedIds);
    setSupported(new Set(mine?.supportedIds ?? []));
  }
  const [supportedRows, setSupportedRows] = useState<SupportedRequest[]>(() => mine?.supported ?? []);
  const [readRows, setReadRows] = useState(mine?.supported);
  if (mine?.supported !== readRows) {
    setReadRows(mine?.supported);
    setSupportedRows(mine?.supported ?? []);
  }
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  // Their open requests (« moi aussi » only shows on open ones), however many older ones they have.
  const ownIds = new Set(mine?.ownOpenIds ?? []);

  async function load(which: PublicRequestTab, cursor: string | null) {
    setLoading(true);
    setFailed(false);
    const answer = await fetchPage(which, cursor);
    setLoading(false);
    if (!answer) return setFailed(true);
    setFoundCount(answer.counts.found);
    setPages((all) => ({ ...all, [which]: { items: [...(cursor ? (all[which]?.items ?? []) : []), ...answer.items], nextCursor: answer.nextCursor } }));
  }

  function choose(value: string) {
    const next = value as RequestsTab;
    setTab(next);
    setFailed(false);
    if (next !== "mine" && !pages[next]) void load(next, null);
  }

  async function meToo(request: PublicRequest) {
    if (!mine) {
      openModal("login", { next: routes.requests });
      return;
    }
    const on = !supported.has(request.id);
    setBusy(request.id);
    const outcome = await toggle(request.id, on);
    setBusy(null);
    if (!outcome.ok) {
      if (outcome.error === "signedOut") openModal("login", { next: routes.requests });
      else if (outcome.error === "rateLimited") toast.error(tAll("states.rateLimited"));
      else toast.error(errorText(tAll, outcome.failure));
      return;
    }
    setSupported((ids) => {
      const next = new Set(ids);
      if (outcome.data.supportedByMe) next.add(request.id);
      else next.delete(request.id);
      return next;
    });
    const recount = (page: Page | undefined) =>
      page && { ...page, items: page.items.map((item) => (item.id === request.id ? { ...item, supportCount: outcome.data.supportCount } : item)) };
    setPages((all) => ({ popular: recount(all.popular), recent: recount(all.recent), found: recount(all.found) }));
    setSupportedRows((rows) => rows.map((item) => (item.id === request.id ? { ...item, supportCount: outcome.data.supportCount } : item)));
  }

  const current = tab === "mine" ? null : pages[tab];
  const row = (request: PublicRequest) => (
    <RequestRow
      key={request.id}
      request={request}
      now={clock}
      meToo={{ own: ownIds.has(request.id), supported: supported.has(request.id), busy: busy === request.id, onToggle: () => void meToo(request) }}
    />
  );
  const counts = { found: foundCount, mine: mine?.items.length ?? 0 };

  return (
    <div className="min-w-0">
      <Tabs value={tab} onValueChange={choose}>
        {/* Four tabs overflow a phone: they scroll sideways, the bar flush on the list's edge. The grey rule is
            the list's own border and the current tab's black line lies on it, never a second rule beside it
            (story 16-04: the line sat 5 px under the rule, the ScrollArea's border another rule again). */}
        <ScrollArea orientation="horizontal" className="w-full">
          <TabsList
            variant="line"
            aria-label={t("tabsLabel")}
            className="w-max min-w-full justify-start gap-1 border-b border-line p-0"
          >
            {TABS.filter((name) => !(hideMine && name === "mine")).map((name) => (
              <TabsTrigger
                key={name}
                value={name}
                className="h-11 flex-none px-3.5 text-[14px] text-muted data-active:text-ink"
              >
                {name === "found" || name === "mine" ? t(`tabs.${name}`, { count: counts[name] }) : t(`tabs.${name}`)}
              </TabsTrigger>
            ))}
          </TabsList>
        </ScrollArea>
      </Tabs>

      <div className="mt-2" aria-busy={loading}>
        {tab === "mine" ? (
          <>
            <MyRequests items={mine?.items ?? []} signedOut={!mine} signInHref={signInHref} now={clock} />
            {supportedRows.length > 0 ? (
              <section className="mt-8">
                <h2 className="text-[15px] font-semibold text-ink">{t("supported")}</h2>
                <ul aria-label={t("supported")} className="m-0 mt-2 list-none p-0">
                  {/* Story 11-09 review: a « moi aussi » sees the book the shops put on sale too. */}
                  {supportedRows.map((request) =>
                    request.answers.length > 0 ? (
                      <RequestRow
                        key={request.id}
                        request={request}
                        now={clock}
                        byCopies
                        meToo={{ own: ownIds.has(request.id), supported: supported.has(request.id), busy: busy === request.id, onToggle: () => void meToo(request) }}
                      >
                        <FoundBook answers={request.answers} />
                      </RequestRow>
                    ) : (
                      row(request)
                    ),
                  )}
                </ul>
              </section>
            ) : null}
          </>
        ) : failed && !current?.items.length ? (
          <ErrorState level={2} label={t(`empty.${tab}.label`)} title={t("failed")} retry={{ label: t("retry"), onClick: () => void load(tab, current?.nextCursor ?? null) }} />
        ) : !current ? (
          <p className="py-10 text-[15px] text-muted">{t("loading")}</p>
        ) : current.items.length === 0 ? (
          // The empty state opens on its own ink rule: kept clear of the tab bar's rule, never a second line under the tabs (16-04).
          <EmptyState linkAs={Link} level={2} art="empty" className="mt-8" label={t(`empty.${tab}.label`)} title={t(`empty.${tab}.title`)} description={t(`empty.${tab}.description`)} />
        ) : (
          <>
            <ul aria-label={t(`tabs.${tab}`, { count: foundCount })} className="m-0 list-none p-0">
              {current.items.map(row)}
            </ul>
            {/* « Voir la suite » failed: the rows read so far stay, the error and its retry under them. */}
            {failed ? (
              <p role="alert" className="mt-6 flex flex-wrap items-center gap-3 text-[14px] text-ink-2">
                {t("moreFailed")}
                <Button type="button" variant="outline" disabled={loading} className="h-11 px-5 text-[14px]" onClick={() => void load(tab, current.nextCursor)}>
                  {t("retry")}
                </Button>
              </p>
            ) : current.nextCursor ? (
              <Button type="button" variant="outline" disabled={loading} className="mt-6 h-11 px-5 text-[14px]" onClick={() => void load(tab, current.nextCursor)}>
                {t("more")}
              </Button>
            ) : null}
          </>
        )}
      </div>
      <p className="mt-[18px] text-[13px] text-muted">{t("footnote", { days: REQUEST_RULES.lifetimeDays })}</p>
    </div>
  );
}
