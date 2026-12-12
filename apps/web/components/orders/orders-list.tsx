"use client";

import type { OrderList, OrderSummary } from "@binah/openapi-client";
import { formatXaf, type OrderTab } from "@binah/shared";
import { BookCover } from "@binah/ui/components/book-cover";
import { Button } from "@binah/ui/components/button";
import { EmptyState } from "@binah/ui/components/states";
import { Tabs, TabsList, TabsTrigger } from "@binah/ui/components/tabs";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { ChevronRightIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { eyebrowClass } from "@/components/home/section-head";
import { Link, useRouter } from "@/i18n/navigation";
import { orderHref } from "@/lib/cart";
import { routes } from "@/lib/navigation";
import { fetchOrders, ORDER_LIST_TABS } from "@/lib/orders";
import { OrderStatus } from "./order-status";

/** What one tab has loaded so far. */
type TabPages = { items: OrderSummary[]; nextCursor: string | null };

/** « 9 nov. », « 23 nov. 2025 », « Aujourd’hui »: an order's day as Douala reads it. */
export function orderDay(at: string, locale: string, today: string, now: Date = new Date()): string {
  const zone = { timeZone: "Africa/Douala" } as const;
  const day = (date: Date) => new Intl.DateTimeFormat("en-CA", { ...zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
  const date = new Date(at);
  if (day(date) === day(now)) return today;
  const sameYear = day(date).slice(0, 4) === day(now).slice(0, 4);
  return new Intl.DateTimeFormat(locale, { ...zone, day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) }).format(date);
}

/** « mars », « mars 2025 »: the month of the first order, for the eyebrow; the year as Douala reads it. */
export function sinceMonth(at: string, locale: string, now: Date = new Date()): string {
  const date = new Date(at);
  const year = (instant: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Douala", year: "numeric" }).format(instant);
  const sameYear = year(date) === year(now);
  return new Intl.DateTimeFormat(locale, { timeZone: "Africa/Douala", month: "long", ...(sameYear ? {} : { year: "numeric" }) }).format(date);
}

/**
 * `/orders` (story 07-05; boards Commandes, Commandes-mobile): « Mes commandes » with its tabs and
 * their counts, one row per order (covers, titles, shop and ref, status, day, total), newest first.
 * The first page of « Toutes » comes from the server; another tab, and the next pages as the reader
 * scrolls to the end, come from the browser (`GET /v1/orders`), each tab keeping what it loaded.
 * The board's « En route » block and « Litige » tab are epic 09's: not shown.
 */
export function OrdersList({ list, firstName, initialTab = "all" }: { list: OrderList; firstName: string; initialTab?: OrderTab }) {
  const t = useTranslations("orders.list");
  const locale = useLocale();
  const router = useRouter();
  const [tab, setTab] = useState<OrderTab>(initialTab);
  const [counts, setCounts] = useState(list.counts);
  const [pages, setPages] = useState<Partial<Record<OrderTab, TabPages>>>({ [initialTab]: { items: list.items, nextCursor: list.nextCursor } });
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const sentinel = useRef<HTMLDivElement>(null);
  const current = pages[tab];

  // The page asked for and not answered yet: a second click or scroll on the same cursor before
  // `loading` re-renders asks nothing (no page twice, no repeated rows).
  const inFlight = useRef<string | null>(null);

  async function load(which: OrderTab, cursor: string | null) {
    const key = `${which}:${cursor ?? ""}`;
    if (inFlight.current === key) return;
    inFlight.current = key;
    setLoading(true);
    setFailed(false);
    const answer = await fetchOrders(which, cursor);
    inFlight.current = null;
    setLoading(false);
    if (!answer.ok) {
      if (answer.error === "signedOut") router.refresh();
      else setFailed(true);
      return;
    }
    setCounts(answer.data.counts);
    setPages((all) => {
      const before = cursor ? (all[which]?.items ?? []) : [];
      return { ...all, [which]: { items: [...before, ...answer.data.items], nextCursor: answer.data.nextCursor } };
    });
  }

  function choose(value: string) {
    const next = value as OrderTab;
    setTab(next);
    setFailed(false);
    if (!pages[next]) void load(next, null);
  }

  // The end of the list in view: the next page. « Voir la suite » stays for a keyboard, a reader
  // who does not scroll, or a browser without IntersectionObserver.
  const hasNext = Boolean(current?.nextCursor);
  useEffect(() => {
    const target = sentinel.current;
    if (!target || !hasNext || loading || failed || typeof IntersectionObserver !== "function") return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void load(tab, current!.nextCursor);
    });
    observer.observe(target);
    return () => observer.disconnect();
    // `load` and `current` are read fresh on each run; the cursor changes with each page.
  }, [hasNext, loading, failed, tab, current?.nextCursor]); // eslint-disable-line react-hooks/exhaustive-deps

  const today = t("today");
  const eyebrow = list.since ? t("eyebrow", { name: firstName, count: counts.all, month: sinceMonth(list.since, locale) }) : t("eyebrowNone", { name: firstName });

  if (counts.all === 0)
    return (
      <EmptyState
        level={1}
        label={t("empty.label")}
        title={t("empty.title")}
        description={t("empty.description")}
        actions={[{ label: t("empty.action"), href: routes.search, variant: "ink" }]}
        linkAs={Link}
      />
    );

  return (
    <div data-slot="orders" className="pb-24">
      <header className="pb-6 desktop:pb-9">
        <p className={eyebrowClass}>{eyebrow}</p>
        <h1 className="mt-3 font-serif text-[34px] leading-[1.02] text-ink desktop:text-[48px]">{t("title")}</h1>
      </header>

      <Tabs value={tab} onValueChange={choose}>
        <TabsList variant="line" aria-label={t("tabsLabel")} className="h-auto w-full justify-start gap-1 border-b border-line p-0">
          {ORDER_LIST_TABS.map((name) => (
            <TabsTrigger key={name} value={name} className="h-11 flex-none px-3.5 text-[14px] text-muted data-active:text-ink">
              {t(`tabs.${name}`, { count: counts[name] })}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <div className="mt-2.5" aria-busy={loading}>
        {current && current.items.length === 0 && !loading ? <p className="py-10 text-[15px] text-muted">{t(`emptyTab.${tab}`)}</p> : null}
        <ul aria-label={t("title")}>
          {current?.items.map((order) => (
            <li key={order.ref}>
              <OrderRow order={order} day={orderDay(order.createdAt, locale, today)} />
            </li>
          ))}
        </ul>
        <div ref={sentinel} aria-hidden="true" className="h-px" />
        {loading ? (
          <output className="block py-6 text-center text-[14px] text-muted">{t("loading")}</output>
        ) : null}
        {failed ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 py-6 text-[14px] text-ink-2">
            <span>{t("failed")}</span>
            <Button type="button" variant="outline" onClick={() => void load(tab, current?.nextCursor ?? null)}>
              {t("retry")}
            </Button>
          </div>
        ) : null}
        {hasNext && !loading && !failed ? (
          <div className="flex justify-center py-6">
            <Button type="button" variant="outline" onClick={() => void load(tab, current!.nextCursor)}>
              {t("more")}
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** One order (board Commandes' `.orow`): rows, not cards; the day and the arrow hide on a phone. */
function OrderRow({ order, day }: { order: OrderSummary; day: string }) {
  const t = useTranslations("orders.list");
  return (
    <Link
      href={orderHref(order.ref)}
      aria-label={t("open", { ref: order.ref })}
      className={cn(
        "grid grid-cols-[70px_minmax(0,1fr)_auto] items-center gap-3.5 border-t border-line py-4.5 text-ink no-underline transition-colors hover:bg-mist/55 desktop:grid-cols-[120px_minmax(0,1fr)_150px_130px_24px] desktop:gap-6 desktop:px-1.5 desktop:py-5.5",
        focusRing,
      )}
    >
      <span className="flex" aria-hidden="true">
        {order.covers.map((cover, index) => (
          <span
            key={`${cover.title}-${index}`}
            className={cn(
              "-mr-4.5 flex h-11.5 w-8.5 shrink-0 items-center justify-center overflow-hidden rounded-cover bg-mist shadow-thumb desktop:-mr-5.5 desktop:h-15.5 desktop:w-11.5",
              index === 1 && "rotate-[5deg]",
              index === 2 && "-rotate-[4deg]",
            )}
          >
            <BookCover title={cover.title} author={cover.author} photo={cover.photoUrl ? { src: cover.photoUrl, alt: "" } : undefined} className="w-full" />
          </span>
        ))}
      </span>
      <span className="min-w-0">
        <span className="block truncate font-serif text-[20px] leading-[1.1] desktop:text-[23px]">{order.titles.join(", ")}</span>
        <span className="mt-1 block text-[13px] text-muted">
          {order.store.name} · <span className="font-mono">{order.ref}</span>
        </span>
        <OrderStatus order={order} className="mt-2.5" />
      </span>
      <span className="hidden text-[13.5px] text-muted desktop:block">{day}</span>
      <span className="text-right font-mono text-[15px] whitespace-nowrap desktop:text-[17px]">{formatXaf(order.totalXaf)}</span>
      <ChevronRightIcon aria-hidden="true" className="hidden size-5 desktop:block" />
    </Link>
  );
}
