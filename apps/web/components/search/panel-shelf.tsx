"use client";

import { createApiClient, type DiscoverData } from "@binah/openapi-client";
import { BookCover } from "@binah/ui/components/book-cover";
import { Button } from "@binah/ui/components/button";
import { Skeleton } from "@binah/ui/components/skeleton";
import { SlideRow } from "@binah/ui/components/slide-row";
import { Tabs, TabsList, TabsTrigger } from "@binah/ui/components/tabs";
import { useIsDesktop } from "@binah/ui/hooks/use-is-desktop";
import { drawnLine } from "@binah/ui/lib/drawn-line";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { useFormat } from "@/lib/format";
import { realCover } from "@/lib/kept-covers";
import { bookHref, NO_SEARCH_FILTERS, searchAddressHref } from "@/lib/search";

/** The browser's client of the API, on the site's own origin (`/api`, next.config rewrites). */
const browserApi = createApiClient("/api");

/** How long the tab reuses the shelves, as the API's `Cache-Control` says. */
const FRESH_MS = 60_000;
const TIMEOUT_MS = 8_000;
let kept: { at: number; data: DiscoverData } | null = null;

async function askShelves(signal: AbortSignal): Promise<DiscoverData> {
  const { data, response } = await browserApi.GET("/v1/discover", { signal });
  if (!response.ok || !data) throw new Error("discover");
  kept = { at: Date.now(), data };
  return data;
}

const POPULAR = "popular";
type ShelfBook = DiscoverData["popular"][number];
/** The real covers first, then the drawn ones, the copies' photos last; otherwise in the API's order. */
const rank = (book: ShelfBook) => (realCover(book) ? 0 : book.photoUrl ? 2 : 1);
const realCoversFirst = (a: ShelfBook, b: ShelfBook) => rank(a) - rank(b);

/** How wide a generated cover or a copy's photo is, at a cover's height. */
const PLACE = "w-[calc(var(--cover)*2/3)]";

/**
 * The search panel's shelf (owner's request of 01/01/2027): the books really in stock (`GET /v1/discover`,
 * story 16-03). The reader picks a shelf by its name, « Les plus demandés » then the rayons: a list beside the books on a
 * computer (as the results beside their book), a row over them on a phone. Their covers stand
 * whole, each over its title and price.
 */
export function PanelShelf({ onPick, searches }: { onPick: () => void; /** The searches to try, under the names on a computer. */ searches: ReactNode }) {
  const t = useTranslations("liveSearch.idle");
  const tDiscover = useTranslations("search.discover");
  const tRayon = useTranslations("search.filters");
  const tPrice = useTranslations("liveSearch");
  const format = useFormat();
  const [data, setData] = useState<DiscoverData | null>(() => kept?.data ?? null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const desktop = useIsDesktop();
  const [picked, setPicked] = useState<string>(POPULAR);

  useEffect(() => {
    if (kept && Date.now() - kept.at < FRESH_MS) return;
    const controller = new AbortController();
    // By hand: `AbortSignal.any` is missing on the phones of a few years ago.
    const deadline = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let gone = false;
    askShelves(controller.signal)
      .then(setData, () => {
        // Too slow is a failure too; only a closed panel says nothing.
        if (!gone) setFailed(true);
      })
      .finally(() => clearTimeout(deadline));
    return () => {
      gone = true;
      clearTimeout(deadline);
      controller.abort();
    };
  }, [attempt]);

  if (!data && failed)
    return (
      <>
      <div className="mt-6 flex flex-wrap items-center gap-x-5 px-[18px] text-[15px] text-muted desktop:px-8" role="status">
        {t("shelfFailed")}
        <Button
          variant="bare"
          type="button"
          onClick={() => {
            setFailed(false);
            setAttempt((count) => count + 1);
          }}
          className={cn("group/link min-h-11 rounded-full font-medium text-accent-strong", focusRing)}
        >
          <span className={drawnLine}>{t("shelfRetry")}</span>
        </Button>
      </div>
      {/* The searches do not need the shelves. */}
      {desktop ? <div className="px-8 py-5">{searches}</div> : null}
      </>
    );
  // Nothing in stock anywhere: no shelf, the suggestions stay.
  if (data && data.popular.length === 0) return desktop ? <div className="px-8 py-5">{searches}</div> : null;

  const shelves = data ? [{ key: POPULAR, name: tDiscover("popular"), books: data.popular, more: undefined }, ...data.rayons.map(({ rayon, books }) => ({ key: rayon as string, name: tRayon(`rayonChips.${rayon}`), books, more: searchAddressHref({ ...NO_SEARCH_FILTERS, q: null, rayon }) }))] : [];
  const shelf = shelves.find(({ key }) => key === picked) ?? shelves[0];

  const names = shelves.map(({ key, name }) => (
    <TabsTrigger
      key={key}
      value={key}
      className={cn(
        "group/link h-11 flex-none justify-start rounded-full border-0 bg-transparent px-0 text-[14px] font-normal text-muted shadow-none after:hidden hover:text-ink data-[state=active]:bg-transparent data-[state=active]:font-medium data-[state=active]:text-ink desktop:h-[34px] desktop:w-fit!",
        focusRing,
      )}
    >
      <span className={cn(drawnLine, "group-data-[state=active]/link:bg-[length:100%_1px]")}>{name}</span>
    </TabsTrigger>
  ));
  const seeAll = shelf?.more ? (
    <Link href={shelf.more} onClick={onPick} aria-label={tDiscover("seeAllOf", { shelf: shelf.name })} className={cn("group/link inline-flex min-h-11 items-center rounded-full text-[14px] font-medium whitespace-nowrap text-accent-strong no-underline", focusRing)}>
      <span className={drawnLine}>{tDiscover("seeAll")} →</span>
    </Link>
  ) : null;

  const books = (
    // Another shelf starts from its first book.
    <SlideRow
      key={shelf?.key ?? "loading"}
      edge={desktop ? "end" : "panel"}
      className="min-w-0 desktop:-ml-6"
      head={
        desktop && shelf ? (
          <div className="flex h-11 items-center gap-5">
            <h3 className="truncate font-serif text-[28px] leading-none tracking-[-0.01em] text-ink">{shelf.name}</h3>
            {seeAll}
          </div>
        ) : undefined
      }
    >
      <ul aria-label={shelf ? tDiscover("shelf", { shelf: shelf.name }) : tDiscover("loading")} className="group/books gap-4 pt-4 pb-8 desktop:gap-6">
        {shelf
          ? [...shelf.books].sort(realCoversFirst).map((book, index) => (
              <li key={book.slug} className="motion-safe:animate-bs-shelve" style={{ animationDelay: `${Math.min(index, 8) * 35}ms` }}>
                <Link href={bookHref(book.slug)} onClick={onPick} className={cn("group/book grid w-min rounded-sm text-ink no-underline transition-opacity duration-200 group-has-[a:hover]/books:opacity-60 hover:opacity-100!", focusRing)}>
                  <span className="flex h-(--cover) items-end motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-(--ease-spring) motion-safe:group-hover/book:-translate-y-2">
                    {realCover(book) ? (
                      // A real cover: whole, at its own proportions.
                      <img src={realCover(book)!} alt="" className="block h-(--cover) w-auto max-w-none rounded-l-cover-spine rounded-r-cover shadow-cover" />
                    ) : (
                      <BookCover title={book.title} author={book.author} photo={book.photoUrl ? { src: book.photoUrl, alt: "" } : undefined} className={PLACE} />
                    )}
                  </span>
                  <span className="mt-3 w-0 min-w-full truncate font-serif text-[15px] leading-tight group-hover/book:text-accent-strong">{book.title}</span>
                  <span className="mt-0.5 w-0 min-w-full truncate text-[12.5px] text-muted">{book.author}</span>
                  <span className="mt-1 w-0 min-w-full truncate text-[13px] text-ink">
                    {book.shopsCount > 1 ? <span className="text-muted">{tPrice("from")} </span> : null}
                    {tPrice("price", { price: format.priceDigits(book.minPriceXaf) })}
                  </span>
                </Link>
              </li>
            ))
          : Array.from({ length: 5 }, (_, index) => (
              <li key={index} aria-hidden="true">
                <Skeleton className={cn("h-(--cover)", PLACE)} />
                <Skeleton className="mt-3 h-3.5 w-20" />
                <Skeleton className="mt-1.5 h-3 w-12" />
              </li>
            ))}
        {!desktop && seeAll ? <li className="flex h-(--cover) items-center">{seeAll}</li> : null}
      </ul>
    </SlideRow>
  );

  return (
    <Tabs value={shelf?.key ?? POPULAR} onValueChange={setPicked} orientation={desktop ? "vertical" : "horizontal"} aria-busy={!data || undefined} className="mt-2 min-w-0 gap-0 [--cover:clamp(150px,32dvh,280px)] desktop:mt-0 desktop:grow desktop:[--cover:clamp(150px,calc(100svh-370px),268px)]">
      {desktop ? (
        <div className="relative grid min-w-0 grow grid-cols-[minmax(0,172px)_minmax(0,1fr)] gap-x-8 pt-5 pl-8">
          {/* Every shelf in sight, none to slide to. */}
          <div className="flex min-w-0 flex-col justify-between gap-5 pt-1 pb-7">
            <TabsList variant="line" aria-label={t("shelves")} className="h-fit! w-full flex-col items-start justify-start gap-0 bg-transparent p-0">
              {shelf ? names : <Skeleton className="h-64 w-40" />}
            </TabsList>
            {searches}
          </div>
          <div className="relative flex min-w-0 flex-col">{books}</div>
        </div>
      ) : (
        <>
          <SlideRow edge="panel" current={shelf?.key}>
            <TabsList variant="line" aria-label={t("shelves")} className="h-auto justify-start gap-6 rounded-none bg-transparent p-0">
              {shelf ? names : <Skeleton className="my-3 h-5 w-64" />}
            </TabsList>
          </SlideRow>
          {books}
        </>
      )}
    </Tabs>
  );
}
