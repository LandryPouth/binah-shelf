import type { BookCard, ConnectedHome as Home, ReaderTaste } from "@binah/openapi-client";
import { BentoGrid, Tile, TileLabel } from "@binah/ui/components/bento";
import { BookCover } from "@binah/ui/components/book-cover";
import { buttonVariants } from "@binah/ui/components/button";
import { MatchPill } from "@binah/ui/components/match-pill";
import { Rail, RailItem } from "@binah/ui/components/rail";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { LanguagesLine } from "@/components/catalog/languages-line";
import { useHandoverWords } from "@/components/orders/handover-words";
import { Link } from "@/i18n/navigation";
import { orderHref } from "@/lib/cart";
import { useFormat } from "@/lib/format";
import { routes } from "@/lib/navigation";
import { bookHref } from "@/lib/search";
import { storeHref } from "@/lib/stores";
import { tasteChip } from "./taste-chip";
import { TastesButton, TastesProvider } from "./tastes-dialog";

type Tiles = Home["tiles"];

/** The tile's big line (`.mid` of the board) and its foot (`.foot`: a muted fact, then the arrow). */
const mid = "mt-2.5 font-serif text-[21px] leading-[1.15] text-balance desktop:text-[24px]";
const foot = "mt-auto flex items-baseline justify-between gap-3 pt-3 text-[13px]";
const arrow = "font-medium whitespace-nowrap";
/** The rails of the bento: the tile's padding is the rail's edge on a phone. */
const RAIL_FRAME = "-mx-3.5 desktop:mx-0";
const RAIL_SCROLL = "scroll-px-3.5 px-3.5 desktop:scroll-px-0 desktop:px-0";

/**
 * The connected home (story 11-07; boards Accueil-connecte and Accueil-connecte-mobile): the
 * greeting, then the bento — the only cards RULES.md allows — with « Pour vous, cette semaine »,
 * the tiles that have something to say (never an empty one), « Parce que vous avez aimé … », then
 * « Ce qu'on retient » and « Vos libraires ». « Le fil » is Phase 2: not built.
 */
export function ConnectedHome({ home }: { home: Home }) {
  const tiles = presentTiles(home.tiles);
  return (
    <TastesProvider tastes={home.tastes}>
      <div data-slot="connected-home" className="pb-16 desktop:pb-24">
        <Hello home={home} />
        <BentoGrid className="auto-rows-[minmax(140px,auto)] desktop:auto-rows-[minmax(168px,auto)]">
          <PicksTile home={home} />
          {tiles}
          {home.similar ? <SimilarTile similar={home.similar} /> : null}
        </BentoGrid>
        <div className="mt-12 grid gap-12 desktop:mt-16 desktop:grid-cols-2 desktop:gap-16">
          <Retained tastes={home.tastes} />
          <YourShops shops={home.shops} />
        </div>
      </div>
    </TastesProvider>
  );
}

/** « Vendredi 27 novembre · Bastos, Yaoundé », « Bonjour, Aïcha. », the tagline and the two buttons. */
function Hello({ home }: { home: Home }) {
  const t = useTranslations("connectedHome.hello");
  const tOrders = useTranslations("orders");
  const format = useFormat();
  const { firstName, today, place } = home.greeting;
  // Noon in Douala: the weekday of the API's day, whatever the server's own zone.
  const date = format.weekdayDate(`${today}T12:00:00+01:00`);
  const city = place ? tOrders(`cities.${place.city}`) : null;
  const where = place && city ? (place.district ? t("place", { district: place.district, city }) : city) : "none";
  return (
    <div data-slot="hello" className="flex flex-wrap items-end justify-between gap-6 pt-6 pb-5 desktop:pt-12 desktop:pb-9">
      <div className="min-w-0">
        <p className="text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">{t("eyebrow", { date, place: where })}</p>
        <h1 className="mt-2.5 font-serif text-[40px] leading-none tracking-[-0.01em] text-ink desktop:text-[56px]">
          {firstName ? t("title", { name: firstName }) : t("titleNoName")}
        </h1>
        <p className="mt-2 font-serif text-[17px] text-ink-2 italic desktop:text-xl">{t("tagline")}</p>
      </div>
      <div className="hidden gap-2.5 desktop:flex">
        <Link href={routes.shelf} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "rounded-full px-4")}>
          {t("shelf", { count: home.shelfCount })}
        </Link>
        <Link href={routes.search} className={cn(buttonVariants({ variant: "ink", size: "lg" }), "rounded-full px-4")}>
          {t("search")}
        </Link>
      </div>
    </div>
  );
}

/** « Pour vous, cette semaine »: 4 books with « 94 % pour vous »; no signal yet, the invitation to say. */
function PicksTile({ home }: { home: Home }) {
  const t = useTranslations("connectedHome.picks");
  return (
    <section aria-labelledby="t-picks" data-slot="picks" className="contents">
      <Tile w={2} h={2} className="max-desktop:row-span-1">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="t-picks" className="font-serif text-[25px] leading-tight text-ink desktop:text-[30px]">
            {t("title")}
          </h2>
          <TastesButton variant="link">{t("why")}</TastesButton>
        </div>
        {home.picks.length > 0 ? (
          <Rail aria-label={t("rail")} className={cn("mt-3 desktop:mt-4", RAIL_FRAME)} viewportClassName={RAIL_SCROLL}>
            {home.picks.map((pick) => (
              <RailItem key={pick.slug} className="w-[132px] desktop:w-[calc((100%-3*16px)/4)]">
                <PickBook book={pick} match={<MatchPill percent={pick.matchPercent} label={t("match")} />} />
              </RailItem>
            ))}
          </Rail>
        ) : (
          <AskTastes kind={home.hasSignals ? "none" : "ask"} />
        )}
      </Tile>
    </section>
  );
}

/** No pick: a new reader is asked for their tastes; a reader with signals, to widen them. Never an empty tile. */
function AskTastes({ kind }: { kind: "ask" | "none" }) {
  const t = useTranslations("connectedHome.picks");
  const words = kind === "ask" ? { title: t("ask.title"), body: t("ask.body"), action: t("ask.action") } : { title: t("none.title"), body: t("none.body"), action: t("none.action") };
  return (
    <div data-slot={`picks-${kind}`} className="mt-auto flex flex-col items-start gap-3 pt-6">
      <p className="font-serif text-[22px] leading-tight text-ink desktop:text-[26px]">{words.title}</p>
      <p className="max-w-[44ch] text-sm text-ink-2">{words.body}</p>
      <TastesButton variant="ink">{words.action}</TastesButton>
    </div>
  );
}

/** A pick: the pill, the cover, the title, « 7 500 F · 2 boutiques ». */
function PickBook({ book, match }: { book: BookCard; match: ReactNode }) {
  const t = useTranslations("connectedHome.picks");
  const format = useFormat();
  const photo = book.photoUrl ? { src: book.photoUrl, alt: "" } : undefined;
  return (
    <Link href={bookHref(book.slug)} className={cn("group block rounded-sm", focusRing)}>
      <span className="mb-2 block">{match}</span>
      <BookCover title={book.title} author={book.author} photo={photo} className="transition-transform duration-200 group-hover:-translate-y-0.5" />
      <p className="mt-2.5 truncate font-serif text-[15px] leading-tight text-ink">{book.title}</p>
      <p className="mt-0.5 truncate text-[12.5px] text-muted">
        <span className="font-mono text-ink">
          {book.shopsCount > 1 ? `${t("from")} ` : ""}
          {format.price(book.minPriceXaf)}
        </span>{" "}
        · {t("offers", { count: book.shopsCount })}
      </p>
      <LanguagesLine languages={book.languages} titleLanguage={book.titleLanguage} className="mt-0.5 block truncate text-[12.5px] text-muted" />
    </Link>
  );
}

/** The four places beside « Pour vous » on a desktop (two rows of two). */
const TILE_SLOTS = 4;
/** What fills a place no tile has something to say for: an action, never an empty tile nor a made-up fact. */
const ACTIONS = [
  { key: "ask", href: routes.requests },
  { key: "search", href: routes.search },
  { key: "stores", href: routes.stores },
  { key: "wishes", href: routes.search },
] as const;

/**
 * The tiles with something to say, in the board's order; the others are left out. The places
 * left beside « Pour vous » take an action tile each (ask for a book, search, the bookshops), so
 * the bento never shows a hole (`ui-never-empty`).
 */
function presentTiles(tiles: Tiles): ReactNode[] {
  const present = [
    tiles.onItsWay ? <OnItsWayTile key="onItsWay" order={tiles.onItsWay} /> : null,
    tiles.foundRequest ? <FoundTile key="found" found={tiles.foundRequest} /> : null,
    tiles.shelf ? <ShelfTile key="shelf" shelf={tiles.shelf} /> : null,
    tiles.city ? <CityTile key="city" city={tiles.city} /> : null,
  ].filter(Boolean);
  const actions = ACTIONS.slice(0, TILE_SLOTS - present.length).map((action) => <ActionTile key={action.key} action={action.key} href={action.href} />);
  return [...present, ...actions];
}

/** An action in a place no tile fills: « Un livre introuvable ? », « Tous les livres en stock »… */
function ActionTile({ action, href }: { action: (typeof ACTIONS)[number]["key"]; href: string }) {
  const t = useTranslations("connectedHome.tiles");
  return (
    <Tile href={href} linkAs={Link}>
      <TileLabel>{t(`actions.${action}.label`)}</TileLabel>
      <span data-slot="tile-title" className={mid}>
        {t(`actions.${action}.title`)}
      </span>
      <span className={foot}>
        <span />
        <span className={arrow}>{t(`actions.${action}.action`)}</span>
      </span>
    </Tile>
  );
}

/** « En route »: « Ville cruelle », « Page 237 · Livraison », the delay in the page's language; never a carrier. */
function OnItsWayTile({ order }: { order: NonNullable<Tiles["onItsWay"]> }) {
  const t = useTranslations("connectedHome.tiles.onItsWay");
  const format = useFormat();
  const tOrders = useTranslations("orders");
  const words = useHandoverWords();
  const when = order.mode === "CUSTOMER_PICKUP" ? words.slot(order) : words.delay(order);
  return (
    <Tile variant="ink" href={orderHref(order.ref)} linkAs={Link}>
      <TileLabel>{t("label")}</TileLabel>
      <span data-slot="tile-title" className={mid}>
        {t("title", { title: format.copyTitle(order.title, order.language), others: order.otherBooks })}
      </span>
      <span className={foot}>
        <span className="min-w-0 text-sky">
          <span className="block desktop:truncate">{t("meta", { shop: order.storeName, mode: tOrders(`modes.${order.mode}`) })}</span>
          {when ? <span className="block desktop:truncate">{when}</span> : null}
        </span>
        <span className={arrow}>{t("action")}</span>
      </span>
    </Tile>
  );
}

/** « Demande exaucée »: « 2 boutiques ont Le Monde s'effondre », « dès 5 500 F ». */
function FoundTile({ found }: { found: NonNullable<Tiles["foundRequest"]> }) {
  const t = useTranslations("connectedHome.tiles.found");
  const format = useFormat();
  return (
    <Tile variant="sky" href={found.bookSlug ? bookHref(found.bookSlug) : routes.requests} linkAs={Link}>
      <TileLabel>{t("label")}</TileLabel>
      <span data-slot="tile-title" className={mid}>
        {t.rich("title", { shops: found.shops, title: found.title, em: (chunks) => <em>{chunks}</em> })}
      </span>
      <span className={foot}>
        <span className="text-ink-2">{t("from", { price: format.price(found.priceXaf) })}</span>
        <span className={arrow}>{t("action")}</span>
      </span>
    </Tile>
  );
}

/** « Mon étagère »: « Americanah baisse à 7 500 F », « 12 envies · 1 baisse »; no drop, the count alone. */
function ShelfTile({ shelf }: { shelf: NonNullable<Tiles["shelf"]> }) {
  const t = useTranslations("connectedHome.tiles.shelf");
  const format = useFormat();
  const drop = shelf.dropTitle !== null && shelf.dropPriceXaf !== null;
  return (
    <Tile href={routes.shelf} linkAs={Link}>
      <TileLabel>{t("label")}</TileLabel>
      <span data-slot="tile-title" className={mid}>
        {drop ? t("drop", { title: format.copyTitle(shelf.dropTitle!, shelf.dropLanguage), price: format.price(shelf.dropPriceXaf!) }) : t("count", { count: shelf.count })}
      </span>
      <span className={foot}>
        <span className="text-muted">{t("meta", { count: shelf.count, drops: shelf.drops })}</span>
        <span className={arrow}>{t("action")}</span>
      </span>
    </Tile>
  );
}

/** « Dans votre ville »: « 3 libraires à Yaoundé », « Page 237 est ouverte ». */
function CityTile({ city }: { city: NonNullable<Tiles["city"]> }) {
  const t = useTranslations("connectedHome.tiles.city");
  const tOrders = useTranslations("orders");
  return (
    <Tile href={city.openShopSlug ? storeHref(city.openShopSlug) : routes.stores} linkAs={Link}>
      <TileLabel>{t("label")}</TileLabel>
      <span data-slot="tile-title" className={mid}>
        {t("title", { shops: city.shops, city: tOrders(`cities.${city.city}`) })}
      </span>
      <span className={foot}>
        <span className="min-w-0 truncate text-muted">{city.openShopName ? t("open", { shop: city.openShopName }) : t("closed")}</span>
        <span className={arrow}>{t("action")}</span>
      </span>
    </Tile>
  );
}

/** « Parce que vous avez aimé Les Impatientes »: 5 books, cover beside the words; « Tout voir → » the search. */
function SimilarTile({ similar }: { similar: NonNullable<Home["similar"]> }) {
  const t = useTranslations("connectedHome.similar");
  const format = useFormat();
  return (
    <section aria-labelledby="t-similar" className="contents">
      <Tile w={4}>
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="t-similar" className="font-serif text-[21px] leading-tight text-ink desktop:text-[24px]">
            {t.rich("title", { title: similar.because.title, em: (chunks) => <em>{chunks}</em> })}
          </h2>
          <Link href={routes.search} className={cn("hidden text-[13.5px] font-medium whitespace-nowrap text-accent-strong desktop:inline", focusRing)}>
            {t("all")}
          </Link>
        </div>
        <Rail aria-label={t("rail", { title: similar.because.title })} className={cn("mt-3", RAIL_FRAME)} viewportClassName={RAIL_SCROLL}>
          {similar.books.map((book) => (
            <RailItem key={book.slug} className="w-[92px] desktop:w-[calc((100%-4*16px)/5)]">
              <Link href={bookHref(book.slug)} className={cn("group grid items-center gap-3 rounded-sm desktop:grid-cols-[64px_minmax(0,1fr)]", focusRing)}>
                <BookCover title={book.title} author={book.author} photo={book.photoUrl ? { src: book.photoUrl, alt: "" } : undefined} />
                <span className="min-w-0">
                  <span className="block truncate font-serif text-[14.5px] leading-tight text-ink">{book.title}</span>
                  <span className="mt-0.5 block truncate text-[12.5px] text-muted">{book.author}</span>
                  <span className="mt-0.5 block font-mono text-[12.5px] text-ink">{format.price(book.minPriceXaf)}</span>
                  <LanguagesLine languages={book.languages} titleLanguage={book.titleLanguage} className="mt-0.5 block truncate text-[12.5px] text-muted" />
                </span>
              </Link>
            </RailItem>
          ))}
        </Rail>
      </Tile>
    </section>
  );
}

/** « Ce qu'on retient »: the sentence built from the tastes, the chosen chips, « Affiner mes goûts ». */
function Retained({ tastes }: { tastes: readonly ReaderTaste[] }) {
  const t = useTranslations("connectedHome.retained");
  const tTastes = useTranslations("connectedHome.tastes");
  const sentence = useTasteSentence(tastes);
  return (
    <section aria-labelledby="t-retained" data-slot="retained">
      <h2 id="t-retained" className="font-serif text-[26px] leading-tight text-ink desktop:text-[30px]">
        {t("title")}
      </h2>
      <p className="mt-3 max-w-[52ch] text-[14.5px] text-ink-2">{sentence ?? t("empty")}</p>
      {tastes.length > 0 ? (
        <ul aria-label={t("chips")} className="mt-4 flex flex-wrap gap-2">
          {tastes.map((taste) => (
            <li key={taste} className={cn(tasteChip, "inline-flex items-center bg-ink text-paper shadow-none")}>
              {tTastes(`names.${taste}`)}
            </li>
          ))}
        </ul>
      ) : null}
      <TastesButton className="mt-5">{t("refine")}</TastesButton>
    </section>
  );
}

/**
 * « Vous lisez surtout des romans et des essais, souvent d'occasion. », in the page's language, from
 * the chosen tastes (the web builds it: the API sends the tastes). None chosen: null.
 */
export function useTasteSentence(tastes: readonly ReaderTaste[]): string | null {
  const t = useTranslations("connectedHome.sentence");
  if (tastes.length === 0) return null;
  const words = tastes.filter((taste) => taste !== "ENGLISH" && taste !== "USED").map((taste) => t(`words.${taste as "ROMANS"}`));
  const english = tastes.includes("ENGLISH") ? "yes" : "no";
  const used = tastes.includes("USED") ? "yes" : "no";
  if (words.length === 0) return t("noRayon", { english, used });
  // « des BD et des mangas » already says « et »: then the last one comes with « ainsi que », so
  // the sentence never reads « … et … et … » (review 11-07 round 1).
  const and = t("and");
  const saysAnd = words.some((word) => word.split(" ").includes(and));
  const rayons =
    words.length === 1 ? words[0]! : saysAnd ? `${words.slice(0, -1).join(", ")}, ${t("andAlso")} ${words.at(-1)!}` : `${words.slice(0, -1).join(", ")} ${and} ${words.at(-1)!}`;
  return t("rayons", { rayons, english, used });
}

/** « Vos libraires »: the shops of the reader's orders and shelf, this week's arrivals, « Vitrine ». */
function YourShops({ shops }: { shops: Home["shops"] }) {
  const t = useTranslations("connectedHome.shops");
  return (
    <section aria-labelledby="t-shops" data-slot="your-shops">
      <h2 id="t-shops" className="font-serif text-[26px] leading-tight text-ink desktop:text-[30px]">
        {t("title")}
      </h2>
      {shops.length > 0 ? (
        <ul className="mt-3">
          {shops.map((shop) => (
            <li key={shop.slug} className="flex items-center gap-3 border-b border-line py-3 last:border-b-0">
              <span aria-hidden="true" className="grid size-9 flex-none place-items-center rounded-full bg-accent-soft font-semibold text-ink">
                {shop.name.trim().charAt(0).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <b className="block truncate font-semibold text-ink">{shop.name}</b>
                <span className="block text-[12.5px] text-muted">{t("arrivals", { count: shop.arrivals })}</span>
              </span>
              <Link href={storeHref(shop.slug)} aria-label={t("showcaseOf", { shop: shop.name })} className={cn("text-[13.5px] font-medium text-accent-strong", focusRing)}>
                {t("showcase")}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <>
          <p className="mt-3 max-w-[52ch] text-[14.5px] text-ink-2">{t("empty")}</p>
          <Link href={routes.stores} className={cn("mt-4 inline-block text-[13.5px] font-medium text-accent-strong", focusRing)}>
            {t("browse")}
          </Link>
        </>
      )}
    </section>
  );
}
