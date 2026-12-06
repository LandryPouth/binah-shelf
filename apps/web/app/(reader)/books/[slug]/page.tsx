import type { BookPage as BookPageData } from "@binah/openapi-client";
import { formatXaf } from "@binah/shared";
import { GlassBar } from "@binah/ui/components/glass-bar";
import { Rail, RailItem } from "@binah/ui/components/rail";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { useTranslations } from "next-intl";
import { KeepHeart } from "@/components/catalog/keep-heart";
import { ListingCard } from "@/components/catalog/listing-card";
import { SectionHead } from "@/components/home/section-head";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { canonicalBookHref, getBookPage, teaser } from "@/lib/books";
import { NO_SEARCH_FILTERS, searchAddressHref } from "@/lib/search";
import { storeHref } from "@/lib/stores";
import { getSessionUser } from "@/lib/session";
import { readKept } from "@/lib/shelf";
import { BookSheets } from "./book-sheets";
import { CopyPhotoList, CopyStand } from "./copy-photos";
import { BookDetailsList, ConditionMeaning, ConditionTag, useLanguageName } from "./copy-details";
import { EditionLabel } from "@/components/catalog/edition-label";
import { LastCopyLine, OtherCopies, SoldOutLine, useWhere } from "./other-copies";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * One shop's copy (story 06-03, boards Livre and Livre-mobile). The API decides which copy
 * and what the page may say of other shops (rule P5); the page shows exactly that. The
 * address is canonical: it always names the copy shown (`?listing=`), so a stale, foreign or
 * malformed one is replaced by the API's choice (other parameters kept).
 */
export default async function BookPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const query = await searchParams;
  const requested = query.listing;
  const book = await getBookPage(slug, Array.isArray(requested) ? requested[0] : requested);
  if (!book) notFound();
  const shown = book.listing?.id;
  if (requested !== shown) redirect(canonicalBookHref(book.slug, shown, query));
  // The heart's first state comes from the server (story 06-06): no flash on the first paint.
  const user = shown ? await getSessionUser() : null;
  const kept = user && shown ? await readKept(await visitorApi(), shown) : false;
  return <BookView book={book} heart={{ userId: user?.id ?? null, kept }} />;
}

/** What the page's heart starts from: the reader signed in (`null` signed out), and whether they keep this copy. */
type HeartState = { userId: string | null; kept: boolean };

function BookView({ book, heart }: { book: BookPageData; heart: HeartState }) {
  const t = useTranslations("book");
  const tFilters = useTranslations("search.filters");
  const tStores = useTranslations("stores");
  const languageName = useLanguageName();
  const where = useWhere();
  const { listing } = book;
  // The copy's photos (story 04-03); a copy listed before them may still carry its one photo.
  const photos = listing ? (listing.photos?.length ? listing.photos : listing.photoUrl ? [listing.photoUrl] : []) : [];
  const photoAlt = listing ? t("photoAlt", { shop: listing.store.name }) : "";
  const rayonHref = searchAddressHref({ ...NO_SEARCH_FILTERS, q: null, rayon: book.rayon });
  return (
    <article data-slot="book-page" className="pb-24 desktop:pb-0">
      {listing ? <Breadcrumb book={book} shop={listing.store} rayonHref={rayonHref} /> : null}
      <div className="desktop:mt-7 desktop:grid desktop:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] desktop:items-start desktop:gap-16">
        <div className="desktop:sticky desktop:top-24">
          {/* The copy's photos in order, the main one first (story 04-03); none: the generated cover. */}
          <CopyStand title={book.title} author={book.author} photos={photos} alt={photoAlt}>
            {/* Phone (board Livre-mobile): the heart on the cover's top-right corner. */}
            {listing ? <BookHeart listingId={listing.id} state={heart} className="absolute top-3 right-3 z-10 desktop:hidden" /> : null}
          </CopyStand>
          {photos.length ? <p className="mt-3.5 text-[12.5px] text-muted">{t("photosBy", { shop: listing!.store.name })}</p> : null}
        </div>

        <div className="mt-6 desktop:mt-0">
          {/* No genre or language given (story 04-07): no tag. */}
          {book.rayon || book.language ? (
            <p className="flex flex-wrap gap-2">
              {book.rayon ? <span className="rounded-full bg-mist px-3 py-1 text-[13px] text-ink-2">{tFilters(`rayonNames.${book.rayon}`)}</span> : null}
              {book.language ? <span className="rounded-full bg-mist px-3 py-1 text-[13px] text-ink-2">{languageName(book.language)}</span> : null}
            </p>
          ) : null}
          {/* Desktop: the heart at the title's right end. */}
          <div data-slot="title-row" className="mt-4 flex items-start gap-4">
            <h1 className="min-w-0 flex-1 font-serif text-[40px] leading-[0.98] tracking-[-0.02em] text-balance text-ink desktop:text-[clamp(52px,6vw,92px)] desktop:leading-[0.92] desktop:tracking-[-0.025em]">
              {book.title}
            </h1>
            {listing ? <BookHeart listingId={listing.id} state={heart} className="mt-2 hidden shrink-0 desktop:inline-flex" /> : null}
          </div>
          <p className="mt-2.5 text-muted desktop:text-lg desktop:text-ink">{book.author}</p>
          {book.summary ? <p className="mt-5 hidden max-w-[600px] text-ink-2 desktop:block">{book.summary}</p> : null}
          <div className="mt-6 hidden desktop:block">
            <BookDetailsList book={book} layout="grid" />
          </div>

          {listing ? (
            <>
              <div data-slot="seller" className="mt-6 flex items-center gap-3.5 border-y border-line py-3.5 desktop:mt-10 desktop:border-t-2 desktop:border-t-ink desktop:py-4.5">
                <span className="min-w-0 flex-1">
                  <span className="block text-[12.5px] text-muted">{t("soldBy")}</span>
                  <Link
                    href={storeHref(listing.store.slug)}
                    data-slot="seller-link"
                    className={cn("font-semibold text-ink no-underline hover:text-accent-strong desktop:text-[16.5px]", focusRing)}
                  >
                    {listing.store.name}
                  </Link>
                  <span className="text-[13px] text-muted"> · {where(listing.store)}</span>
                </span>
              </div>
              <div data-slot="price-row" className="flex flex-wrap items-baseline gap-3 py-4 desktop:gap-3.5 desktop:border-b desktop:border-line desktop:pt-5">
                <span className={cn("font-serif text-[30px] leading-none desktop:text-[40px]", listing.quantity === 0 ? "text-muted line-through" : "text-ink")}>
                  {formatXaf(listing.priceXaf)}
                </span>
                <ConditionTag condition={listing.condition} />
                <StockLine quantity={listing.quantity} lastCopy={book.lastCopy} />
                {/* Several editions of the work: this copy's, on its own line (story 04-01). */}
                <EditionLabel edition={listing.edition} className="w-full" />
              </div>
              <LastCopyLine book={book} />
              {listing.quantity === 0 ? <SoldOutLine book={book} /> : null}

              <BookSheets
                closeLabel={t("sheets.close")}
                sheets={[
                  {
                    key: "copy",
                    label: t("rows.copy"),
                    value: t(`conditions.${listing.condition}`),
                    title: t("rows.copy"),
                    description: t(`conditionText.${listing.condition}`),
                    children: (
                      <>
                        <CopyPhotoList photos={photos} alt={photoAlt} />
                        <BookDetailsList book={book} layout="list" />
                      </>
                    ),
                    action: { label: t("sheets.understood") },
                  },
                  {
                    key: "shop",
                    label: t("rows.shop"),
                    value: `${listing.store.name} · ${listing.store.district}`,
                    title: listing.store.name,
                    description: where(listing.store),
                    // Its page (story 03-05): hidden by 06-03 until it existed.
                    action: { label: tStores("seeStorefront"), href: storeHref(listing.store.slug) },
                  },
                  ...(book.summary
                    ? [
                        {
                          key: "summary",
                          label: t("rows.summary"),
                          value: teaser(book.summary),
                          title: t("rows.summary"),
                          children: <p className="text-[15px] leading-relaxed text-ink">{book.summary}</p>,
                        },
                      ]
                    : []),
                ]}
              />

              <PriceBar book={book} />
              <p className="mt-4 text-[12.5px] text-muted">{t("paidOnBinah")}</p>
              <OtherCopies book={book} />
              <div className="mt-12 hidden desktop:block">
                <ConditionMeaning condition={listing.condition} />
              </div>
            </>
          ) : (
            <p className="mt-8 text-muted">{t("noListing")}</p>
          )}
        </div>
      </div>
      <SameRayon book={book} rayonHref={rayonHref} />
    </article>
  );
}

/**
 * The heart of this copy (story 06-06), one per width: the phone's on the cover, the
 * computer's beside the title, the other one hidden (`display: none`, out of the
 * accessibility tree). Both follow each other (`KeepHeart` syncs the same copy's hearts).
 * Only the `shelf` messages go down with it.
 */
function BookHeart({ listingId, state, className }: { listingId: string; state: HeartState; className: string }) {
  return (
    <ClientMessages segment="keepHeart">
      <KeepHeart listingId={listingId} initialKept={state.kept} userId={state.userId} className={className} />
    </ClientMessages>
  );
}

/**
 * « 3 en stock », « Épuisé », and « Dernier exemplaire » only when the API says it is the shop's
 * last copy (rule P5 per shop): a copy at 1 beside the shop's other copies is « 1 en stock ».
 */
function StockLine({ quantity, lastCopy }: { quantity: number; lastCopy: boolean }) {
  const t = useTranslations("book");
  const last = quantity === 1 && lastCopy;
  const text = quantity === 0 ? t("soldOut") : last ? t("lastCopy") : t("stock", { count: quantity });
  return <span className={cn("text-[13.5px]", quantity === 0 || last ? "font-semibold text-accent-strong" : "text-muted")}>{text}</span>;
}

/** « Page 237 / Romans / Les Impatientes » (desktop): the shop's copies and the rayon, as searches. */
function Breadcrumb({ book, shop, rayonHref }: { book: BookPageData; shop: { slug: string; name: string }; rayonHref: string }) {
  const t = useTranslations("book");
  const tFilters = useTranslations("search.filters");
  const link = cn("text-muted no-underline hover:text-accent-strong", focusRing);
  return (
    <nav aria-label={t("breadcrumb")} className="hidden text-[13px] text-muted desktop:block">
      <ol className="flex flex-wrap gap-1.5">
        <li>
          <Link href={searchAddressHref({ ...NO_SEARCH_FILTERS, q: null, store: shop.slug })} className={link}>
            {shop.name}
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

/**
 * The price bar (`GlassBar`): the price and the shop. No « Ajouter au panier » before the
 * cart exists (epic 07, decision of 01/12/2026). A sold-out copy cannot be bought: the bar
 * says « Épuisé », its price struck through (`data-purchase="disabled"`). Phone: floating above the tab bar, leaving with it
 * when the footer comes. Desktop: sticky at the foot of the column (board Livre).
 */
function PriceBar({ book }: { book: BookPageData }) {
  const t = useTranslations("book");
  const listing = book.listing!;
  const soldOut = listing.quantity === 0;
  return (
    <GlassBar
      data-purchase={soldOut ? "disabled" : "open"}
      className={cn(
        "inset-x-4 bottom-[calc(68px+1rem+10px+env(safe-area-inset-bottom))] mx-auto max-w-[420px] rounded-dialog pb-3 pl-5",
        "transition-[translate] duration-300 motion-reduce:transition-none [html[data-footer-on]_&]:translate-y-[calc(100%+68px+3rem+env(safe-area-inset-bottom))]",
        "desktop:sticky desktop:inset-x-auto desktop:bottom-4 desktop:z-20 desktop:mx-0 desktop:mt-5 desktop:max-w-none desktop:translate-y-0! desktop:py-3",
      )}
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs text-muted">
          {t("bar.at", { shop: listing.store.name, condition: t(`conditions.${listing.condition}`) })}
        </span>
        <span className={cn("block font-serif text-[22px] leading-tight", soldOut ? "text-muted line-through" : "text-ink")}>
          {formatXaf(listing.priceXaf)}
        </span>
      </span>
      {soldOut ? <span className="text-[13.5px] font-semibold text-accent-strong">{t("soldOut")}</span> : null}
    </GlassBar>
  );
}

/** « Du même rayon »: other books of the rayon, each one shop's copy (rule P5: never « dès X F »). */
function SameRayon({ book, rayonHref }: { book: BookPageData; rayonHref: string }) {
  const t = useTranslations("book.sameRayon");
  const tFilters = useTranslations("search.filters");
  if (book.sameRayon.length === 0 || !book.rayon) return null;
  return (
    <section aria-labelledby="meme-rayon" className="pt-16 desktop:pt-24">
      <SectionHead id="meme-rayon" eyebrow={tFilters(`rayonNames.${book.rayon}`)} title={t("title")} more={{ href: rayonHref, label: t("more") }} />
      <Rail aria-label={t("rail")} className="-mx-[18px] scroll-px-[18px] px-[18px] desktop:mx-0 desktop:scroll-px-0 desktop:px-0">
        {book.sameRayon.map((item) => (
          <RailItem key={item.listingId} className="w-[150px] desktop:w-[196px]">
            <ListingCard item={item} layout="tile" />
          </RailItem>
        ))}
      </Rail>
    </section>
  );
}
