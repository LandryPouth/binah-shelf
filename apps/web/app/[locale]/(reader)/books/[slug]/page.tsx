import type { BookPage as BookPageData } from "@binah/openapi-client";
import { formatPrice, SHOP_RULES } from "@binah/shared";
import { BookCover } from "@binah/ui/components/book-cover";
import { buttonVariants } from "@binah/ui/components/button";
import { GlassBar } from "@binah/ui/components/glass-bar";
import { Rail, RailItem } from "@binah/ui/components/rail";
import { EmptyState } from "@binah/ui/components/states";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { Link } from "@/i18n/navigation";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { cache, type ReactNode } from "react";
import { EditionLabel } from "@/components/catalog/edition-label";
import { ShopWords } from "@/components/catalog/shop-words";
import { AddToCart } from "@/components/cart/add-to-cart";
import { KeepHeart } from "@/components/catalog/keep-heart";
import { ReportCopy } from "@/components/catalog/report-copy";
import { CoverCredit } from "@/components/catalog/cover-credit";
import { BookCard } from "@/components/catalog/book-card";
import { BookTitles } from "@/components/catalog/book-titles";
import { SectionHead } from "@/components/home/section-head";
import { JsonLd } from "@/components/seo/json-ld";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { getBookPage, type LanguageChoice, languageChoices, markedOffer, offersIn, teaser, UNKNOWN_LANGUAGE } from "@/lib/books";
import { DEFAULT_LOCALE, isLocale, type Locale } from "@/lib/locale";
import { bookJsonLd, localeAlternates, localeUrl, plainDescription } from "@/lib/seo";
import { bookHref, NO_SEARCH_FILTERS, searchAddressHref, searchHref } from "@/lib/search";
import { getSessionUser } from "@/lib/session";
import { BookViewed } from "@/components/connected-home/book-viewed";
import { storeHref } from "@/lib/stores";
import { readKeptIds } from "@/lib/shelf";
import { readCartListingIds } from "@/lib/cart";
import { BookSheets } from "./book-sheets";
import { BookDetailsList, hasDetails, useDetailsTeaser, useLanguageName } from "./copy-details";
import { LanguageChoices } from "./language-choice";
import { OfferRow } from "./offer-row";
import { useFormat } from "@/lib/format";

type Props = {
  params: Promise<{ slug: string; locale?: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const localeOf = (locale: string | undefined): Locale => (isLocale(locale) ? locale : DEFAULT_LOCALE);

/** Once per request: the metadata and the page both ask, in the page's language (story 12-04: the shops' words translated). */
const bookOf = cache((slug: string, locale: Locale) => getBookPage(slug, undefined, locale));

/**
 * What a search engine and a link preview read (story 14-06): the title and author, the
 * summary or a sentence of the offers the page shows, the page in each language, and the
 * cheapest offer's photo (the page's own header picture). Nothing of a reader.
 */
export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const { slug, locale: segment } = await params;
  const locale = localeOf(segment);
  const book = await bookOf(slug, locale);
  if (!book) return {};
  const t = await getTranslations({ locale, namespace: "seo" });
  const description = plainDescription(
    book.summary?.value.trim() || t("bookDescription", { title: book.title, author: book.author, count: book.shopsCount, price: book.minPriceXaf === null ? "" : formatPrice(locale, book.minPriceXaf) }),
  );
  // Story 15-11: whichever printing the address names, one canonical per language (`??`: an answer of before the story).
  const paths = { fr: bookHref(book.addresses?.fr ?? book.slug), en: bookHref(book.addresses?.en ?? book.slug) };
  // The header picture (story 15-01: the edition cover first, else the cheapest offer's main photo).
  const image = book.picture ?? book.offers[0]?.photos[0];
  return {
    title: t("bookTitle", { title: book.title, author: book.author }),
    description,
    alternates: localeAlternates(paths, locale),
    openGraph: { type: "book", title: book.title, description, url: localeUrl(paths[locale], locale), ...(image ? { images: [{ url: image, alt: book.title }] } : {}) },
  };
}

/** Where « Où l'acheter » starts: the phone's bar and the `?listing=` anchor scroll to it. */
const OFFERS_ID = "ou-l-acheter";

/**
 * The book page (story 04-09, boards Livre and Livre-mobile; rule P5 rewritten by the owner on
 * 05/12/2026): the same layout for every book, the work, then every shop's offer in stock. A
 * `?listing=` (the shelf, a shop's page, an old link) marks its offer when it is one of them and
 * is otherwise ignored; the address is never rewritten.
 * Copies in several languages (story 15-13): `?language=` keeps one language's (`offersIn`), for the
 * list, the « N boutiques » line and the phone's bar only.
 */
export default async function BookPage({ params, searchParams }: Props) {
  const { slug, locale } = await params;
  const query = await searchParams;
  const book = await bookOf(slug, localeOf(locale));
  if (!book) notFound();
  // The hearts' first state comes from the server (story 06-06): no flash on the first paint.
  // An admin sees « Retirer ce titre » under the book's other titles (story 15-03) and « Retirer cette
  // couverture » under an edition cover (story 15-01).
  // Always asked (it is cached for the request, the layouts read it anyway): a signed-in reader
  // opening a book with no copy in stock records the view too (story 11-07, review round 1).
  const user = await getSessionUser();
  const admin = user?.role === "ADMIN" && user.emailVerified;
  const kept = user && book.offers.length ? await readKeptIds(await visitorApi()) : new Set<string>();
  // The copies already in the cart: « Ajouter au panier » then keeps their quantity (story 07-02).
  const inCart = user && book.offers.length ? await readCartListingIds(await visitorApi()) : new Set<string>();
  return (
    <>
      {/* Structured data from the offers the page shows (story 14-06, rule P5). */}
      <JsonLd data={bookJsonLd(book, localeUrl(bookHref(book.slug), localeOf(locale)), (other) => localeUrl(bookHref(other), localeOf(locale)))} />
      {/* A signed-in reader opened it: one more signal for their picks (story 11-07); signed out, nothing. */}
      {user ? <BookViewed slug={book.slug} /> : null}
      <BookView
        book={book}
        address={slug}
        marked={markedOffer(query.listing, book.offers)}
        asked={query.language}
        choices={languageChoices(book.offers, localeOf(locale))}
        hearts={{ userId: user?.id ?? null, kept, inCart }}
        admin={admin}
      />
    </>
  );
}

/** What the offers' hearts start from: the reader signed in (`null` signed out), and the copies they keep. */
type Hearts = { userId: string | null; kept: Set<string>; inCart: Set<string> };

function BookView({
  book,
  address,
  marked,
  asked,
  choices,
  hearts,
  admin,
}: {
  book: BookPageData;
  /** The slug the address names, whose query the choice of language changes. */
  address: string;
  marked: string | null;
  /** The address's `?language=`. */
  asked: string | string[] | undefined;
  choices: LanguageChoice[];
  hearts: Hearts;
  admin: boolean;
}) {
  const t = useTranslations("book");
  const tFilters = useTranslations("search.filters");
  const languageName = useLanguageName();
  const detailsTeaser = useDetailsTeaser(book);
  const rayonHref = searchAddressHref({ ...NO_SEARCH_FILTERS, q: null, rayon: book.rayon });
  const cheapest = book.offers[0];
  const cover = book.picture ?? cheapest?.photos[0];
  const details = hasDetails(book);
  // The copies the list, the « N boutiques » line and the phone's bar speak of; all else is the book's.
  const filtered = offersIn(book.offers, asked, marked);
  const shown: BookPageData = filtered
    ? { ...book, offers: filtered.offers, shopsCount: filtered.shopsCount, minPriceXaf: filtered.minPriceXaf, maxPriceXaf: filtered.maxPriceXaf }
    : book;
  const markedCopy = book.offers.find((offer) => offer.listingId === marked);
  return (
    <article data-slot="book-page" className={cn(book.offers.length && offersBarRoom)}>
      <Breadcrumb book={book} rayonHref={rayonHref} />
      <div className="desktop:mt-7 desktop:grid desktop:grid-cols-[340px_minmax(0,1fr)] desktop:items-start desktop:gap-16">
        <div className="desktop:sticky desktop:top-24">
          {/* The card's picture (story 15-01): the edition cover first, else the cheapest offer's main photo; none: the generated cover. */}
          <div
            data-slot="book-stand"
            className="mx-auto flex aspect-[3/4] w-[58%] items-center justify-center overflow-hidden rounded-tile bg-mist desktop:w-full desktop:rounded-sheet"
          >
            <BookCover
              title={book.title}
              author={book.author}
              photo={cover ? { src: cover, alt: book.coverCredit ? t("cover.alt", { title: book.title }) : t("photoAlt", { shop: cheapest!.store.name }) } : undefined}
              className="w-[70%]"
            />
          </div>
          {book.coverCredit ? <CoverCredit credit={book.coverCredit} admin={admin} /> : null}
          {details ? (
            <div className="mt-6.5 hidden desktop:block">
              <BookDetailsList book={book} layout="rows" />
            </div>
          ) : null}
        </div>

        <div className="mt-5 desktop:mt-0">
          {/* No genre or language given (story 04-07): no tag. */}
          {book.rayon || book.language ? (
            <p className="flex flex-wrap gap-2">
              {book.rayon ? <span className="rounded-full px-3 py-1 text-[13px] text-ink-2 ring-1 ring-line-strong ring-inset">{tFilters(`rayonNames.${book.rayon}`)}</span> : null}
              {book.language ? <span className="rounded-full px-3 py-1 text-[13px] text-ink-2 ring-1 ring-line-strong ring-inset">{languageName(book.language)}</span> : null}
            </p>
          ) : null}
          {/* Takes the focus when the admin's last title goes (`BookTitles`). */}
          <h1 tabIndex={-1} className={cn("mt-3 rounded-sm font-serif text-[38px] leading-[0.98] tracking-[-0.02em] text-balance text-ink desktop:mt-4.5 desktop:text-[clamp(52px,6vw,88px)] desktop:leading-[0.92] desktop:tracking-[-0.025em]", focusRing)}>
            {book.title}
          </h1>
          <p className="mt-1.5 text-muted desktop:mt-2.5 desktop:text-lg desktop:text-ink">{book.author}</p>
          <BookTitles titles={book.otherTitles} admin={admin} join={book.joinable ? { slug: book.slug, author: book.author } : null} />
          {cheapest ? <OffersCount book={shown} className="mt-3 desktop:mt-4.5" /> : null}

          {book.summary ? (
            <div className="mt-6.5 hidden max-w-[640px] desktop:block">
              <p className="text-xs font-semibold tracking-[0.12em] text-muted uppercase">{t("rows.summary")}</p>
              {/* The work's summary, in the reader's language when translated (story 12-06). */}
              <ShopWords field={book.summary} className="mt-2 text-base text-ink-2" />
            </div>
          ) : null}

          {/* The phone: the work's summary and details as rows that open a drawer (minimal first). */}
          <BookSheets
            closeLabel={t("sheets.close")}
            sheets={[
              ...(book.summary
                ? [
                    {
                      key: "summary",
                      label: t("rows.summary"),
                      // The teaser is in the language shown: the translation's, else the summary's own (review 2).
                      value: (
                        <span lang={(book.summary.status === "translated" ? book.summary.lang : book.summary.sourceLang) ?? undefined}>
                          {teaser(book.summary.value)}
                        </span>
                      ),
                      title: t("rows.summary"),
                      children: <ShopWords field={book.summary} className="text-[15px] leading-relaxed text-ink" />,
                    },
                  ]
                : []),
              ...(details
                ? [
                    {
                      key: "book",
                      label: t("rows.book"),
                      value: detailsTeaser,
                      extra: book.pages !== null ? t("details.pagesShort", { count: book.pages }) : undefined,
                      title: t("rows.book"),
                      children: <BookDetailsList book={book} layout="list" />,
                      action: { label: t("sheets.understood") },
                    },
                  ]
                : []),
            ]}
          />

          <Offers
            book={shown}
            mixed={choices.length > 1}
            marked={marked}
            hearts={hearts}
            choice={
              choices.length ? (
                <LanguageChoices
                  slug={address}
                  choices={choices}
                  chosen={filtered?.chosen ?? null}
                  shops={shown.shopsCount}
                  listing={markedCopy ? { id: markedCopy.listingId, language: markedCopy.language ?? UNKNOWN_LANGUAGE } : null}
                />
              ) : null
            }
          />
        </div>
      </div>
      {cheapest ? <OffersBar book={shown} hearts={hearts} /> : null}
      <SameRayon book={book} rayonHref={rayonHref} />
    </article>
  );
}

/** « 4 boutiques · 3 800 – 7 500 F » (story 16-01), or « 1 boutique · 7 500 F » when every offer has one price. */
function OffersCount({ book, className }: { book: BookPageData; className?: string }) {
  const format = useFormat();
  const t = useTranslations("book.offers");
  const price = format.priceRange(book.minPriceXaf!, book.maxPriceXaf ?? book.minPriceXaf!);
  return (
    <p data-slot="offers-count" className={cn("flex flex-wrap items-baseline gap-2.5 text-[15px] text-ink desktop:text-base", className)}>
      <span>{t("shops", { count: book.shopsCount })}</span>
      <span aria-hidden="true" className="text-line-strong">
        ·
      </span>
      <span className="whitespace-nowrap font-mono text-base desktop:text-lg">{price}</span>
    </p>
  );
}

/**
 * « Où l'acheter »: one row per offer, cheapest first; none: « Plus aucune boutique ne l'a pour l'instant. »
 * `mixed`: the page's copies differ in language (one of no known language counts), whatever `choice` keeps.
 */
function Offers({ book, mixed, marked, hearts, choice }: { book: BookPageData; mixed: boolean; marked: string | null; hearts: Hearts; choice: ReactNode }) {
  const format = useFormat();
  const t = useTranslations("book");
  const tFilters = useTranslations("search.filters");
  const cityNames = Object.fromEntries(SHOP_RULES.cities.map((city) => [city, tFilters(`cities.${city}`)]));
  const languageName = useLanguageName();
  // Story 15-11: with copies in several languages, each row says its own; 15-12: so does a copy under the book's other title.
  const languageOf = (offer: BookPageData["offers"][number]) =>
    mixed || offer.title ? (offer.language ? languageName(offer.language) : t("offers.languageUnknown")) : null;
  // The copy as a button's name says it: its language too, or two of one shop at one price read the same.
  const named = (offer: BookPageData["offers"][number]) => {
    const condition = t(`conditions.${offer.condition}`);
    const language = [offer.title, languageOf(offer)].filter(Boolean).join(", ");
    return {
      shop: offer.store.name,
      condition: language ? t("offers.conditionAndLanguage", { condition, language }) : condition,
      price: format.price(offer.priceXaf),
    };
  };
  // « Dernier exemplaire » keeps its per-shop meaning: the shop's one copy of this book, in that language, on the page.
  const shopAndLanguage = (offer: BookPageData["offers"][number]) => `${offer.store.slug} ${offer.language}`;
  const perShop = new Map<string, number>();
  for (const offer of book.offers) perShop.set(shopAndLanguage(offer), (perShop.get(shopAndLanguage(offer)) ?? 0) + 1);
  return (
    <section id={OFFERS_ID} aria-labelledby="h-offres" className="mt-8 scroll-mt-20 desktop:mt-11">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="h-offres" className="font-serif text-[30px] leading-[1.05] text-ink desktop:text-[clamp(30px,3vw,40px)] desktop:leading-none">
          {t("offers.title")}
        </h2>
        {book.offers.length > 1 ? <span className="text-[12.5px] text-muted desktop:text-[13px]">{t("offers.order")}</span> : null}
      </div>
      {choice}
      {book.offers.length ? (
        <>
          <ol data-slot="offers" className="mt-3 border-t-2 border-ink desktop:mt-3.5">
            {book.offers.map((offer) => (
              <OfferRow
                key={offer.listingId}
                offer={offer}
                title={book.title}
                author={book.author}
                shopHref={storeHref(offer.store.slug)}
                where={t("where", { district: offer.store.district, city: tFilters(`cities.${offer.store.city}`) })}
                cityNames={cityNames}
                language={languageOf(offer)}
                edition={offer.edition ? <EditionLabel edition={offer.edition} /> : null}
                heart={
                  <ClientMessages segment="keepHeart">
                    <KeepHeart
                      listingId={offer.listingId}
                      initialKept={hearts.kept.has(offer.listingId)}
                      userId={hearts.userId}
                      label={t("offers.keep", named(offer))}
                    />
                  </ClientMessages>
                }
                addToCart={
                  <ClientMessages segment="addToCart">
                    <AddToCart
                      listingId={offer.listingId}
                      userId={hearts.userId}
                      kept={hearts.kept.has(offer.listingId)}
                      inCart={hearts.inCart.has(offer.listingId)}
                      copy={{ title: offer.title ?? book.title, language: offer.language, seller: { name: offer.store.name, city: tFilters(`cities.${offer.store.city}`) } }}
                      label={t("offers.addToCart", named(offer))}
                    />
                  </ClientMessages>
                }
                report={
                  <ReportCopy
                    listingId={offer.listingId}
                    userId={hearts.userId}
                    label={t("report.linkOf", named(offer))}
                  />
                }
                marked={offer.listingId === marked}
                lastCopy={offer.quantity === 1 && perShop.get(shopAndLanguage(offer)) === 1}
              />
            ))}
          </ol>
          <p className="mt-3 text-[12.5px] text-muted desktop:mt-3.5">{t("offers.photosNote")}</p>
        </>
      ) : (
        <EmptyState
          linkAs={Link}
          className="mt-3 border-t-2 border-ink"
          title={t("noneLeft.title")}
          description={t("noneLeft.description")}
          actions={[{ href: searchHref(book.author), label: t("noneLeft.action", { author: book.author }), variant: "line" }]}
        />
      )}
    </section>
  );
}

/**
 * Room under the last offer on a phone, so the bar never sits on it at the end of the page (story 16-04):
 * the bar's top is 160 px above the screen's edge (tab bar 68 + 1rem + 10 px gap + its own ~66 px), the
 * page frame gives 64 px, this the rest and a 1rem breath.
 */
const offersBarRoom = "pb-[calc(7rem+env(safe-area-inset-bottom))] desktop:pb-0";

/**
 * The phone's bar (`GlassBar`, board Livre-mobile): « 4 boutiques · 3 800 – 7 500 F » and a link down
 * to « Où l'acheter », where each offer has its « Ajouter au panier » (story 07-01). With one
 * offer, the bar's own « Ajouter au panier » replaces « Voir l'offre » (story 07-02). Floating above
 * the tab bar, leaving with it when the footer comes; the computer has none, its offers in view.
 */
function OffersBar({ book, hearts }: { book: BookPageData; hearts: Hearts }) {
  const format = useFormat();
  const t = useTranslations("book.offers");
  const tBook = useTranslations("book");
  const tFilters = useTranslations("search.filters");
  const price = format.priceRange(book.minPriceXaf!, book.maxPriceXaf ?? book.minPriceXaf!);
  const only = book.offers.length === 1 ? book.offers[0]! : null;
  const languageName = useLanguageName();
  // Story 15-12: every copy spoken of is under the book's other title: the bar says that title and its language.
  const [first] = book.offers;
  const other = first?.title && book.offers.every((offer) => offer.title === first.title && offer.language === first.language) ? first : null;
  const titled = (offer: BookPageData["offers"][number]) =>
    tBook.rich("offers.otherTitle", { title: offer.title!, language: offer.language ? languageName(offer.language) : t("languageUnknown"), i: (chunks) => <i>{chunks}</i> });
  return (
    <GlassBar
      floating
      className={cn(
        "inset-x-4 bottom-[calc(68px+1rem+10px+env(safe-area-inset-bottom))] mx-auto max-w-[420px] rounded-dialog pb-2.5 pl-4.5",
        "transition-[translate] duration-300 motion-reduce:transition-none [html[data-footer-on]_&]:translate-y-[calc(100%+68px+3rem+env(safe-area-inset-bottom))]",
        "desktop:hidden",
      )}
    >
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        {other ? (
          <span data-slot="bar-title" className="truncate text-xs text-ink-2">
            {titled(other)}
          </span>
        ) : (
          <span className="text-xs text-muted">{t("shops", { count: book.shopsCount })}</span>
        )}
        <span className="whitespace-nowrap font-mono text-lg text-ink">{price}</span>
      </span>
      {only ? (
        <ClientMessages segment="addToCart">
          <AddToCart
            // One copy per language choice: never the previous copy's state.
            key={only.listingId}
            listingId={only.listingId}
            userId={hearts.userId}
            kept={hearts.kept.has(only.listingId)}
            inCart={hearts.inCart.has(only.listingId)}
            copy={{ title: only.title ?? book.title, language: only.language, seller: { name: only.store.name, city: tFilters(`cities.${only.store.city}`) } }}
            label={tBook("offers.addToCart", {
              shop: only.store.name,
              condition: only.title
                ? tBook("offers.conditionAndLanguage", { condition: tBook(`conditions.${only.condition}`), language: only.title })
                : tBook(`conditions.${only.condition}`),
              price: format.price(only.priceXaf),
            })}
            className="h-11 px-5 text-[14.5px]"
          />
        </ClientMessages>
      ) : (
        <a href={`#${OFFERS_ID}`} className={buttonVariants({ variant: "ink", className: "h-11 px-5 text-[14.5px] no-underline" })}>
          {t("seeOffers")}
        </a>
      )}
    </GlassBar>
  );
}

/** « Livres / Romans / Les Impatientes » (desktop): the books, the rayon, as searches. */
function Breadcrumb({ book, rayonHref }: { book: BookPageData; rayonHref: string }) {
  const t = useTranslations("book");
  const tFilters = useTranslations("search.filters");
  const link = cn("text-muted no-underline hover:text-accent-strong", focusRing);
  return (
    <nav aria-label={t("breadcrumb")} className="hidden text-[13px] text-muted desktop:block">
      <ol className="flex flex-wrap gap-1.5">
        <li>
          <Link href={searchAddressHref({ ...NO_SEARCH_FILTERS, q: null })} className={link}>
            {t("books")}
          </Link>
          <span aria-hidden="true"> /</span>
        </li>
        {book.rayon ? (
          <li>
            <Link href={rayonHref} className={link}>
              {tFilters(`rayonNames.${book.rayon}`)}
            </Link>
            <span aria-hidden="true"> /</span>
          </li>
        ) : null}
        <li aria-current="page" className="text-ink">
          {book.title}
        </li>
      </ol>
    </nav>
  );
}

/** « Du même rayon »: other books of the rayon, each once as a book card (story 04-10, A4). */
function SameRayon({ book, rayonHref }: { book: BookPageData; rayonHref: string }) {
  const t = useTranslations("book.sameRayon");
  const tFilters = useTranslations("search.filters");
  if (book.sameRayon.length === 0 || !book.rayon) return null;
  return (
    <section aria-labelledby="meme-rayon" className="pt-16 desktop:pt-24">
      <SectionHead id="meme-rayon" eyebrow={tFilters(`rayonNames.${book.rayon}`)} title={t("title")} more={{ href: rayonHref, label: t("more") }} />
      <Rail aria-label={t("rail")} className="-mx-[18px] desktop:mx-0" viewportClassName="scroll-px-[18px] px-[18px] desktop:scroll-px-0 desktop:px-0">
        {book.sameRayon.map((item) => (
          <RailItem key={item.slug} className="w-[150px] desktop:w-[196px]">
            <BookCard book={item} layout="tile" />
          </RailItem>
        ))}
      </Rail>
    </section>
  );
}
