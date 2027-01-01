import type { HomeData } from "@binah/openapi-client";
import { useTranslations } from "next-intl";
import { Suspense, use } from "react";
import { Bookshops, BookshopsLoading } from "@/components/home/bookshops";
import { Compare } from "@/components/home/compare";
import { Hero } from "@/components/home/hero";
import { HomeBlocks } from "@/components/home/home-blocks";
import { Picks, PicksLoading } from "@/components/home/picks";
import { MoneyPromise } from "@/components/home/money-promise";
import { type DiscoverAnswer, getDiscover } from "@/lib/discover";
import { getHome } from "@/lib/home";
import { DEFAULT_LOCALE, type Locale } from "@/lib/locale";
import { type ShopWindow, getShopWindows } from "@/lib/shop-windows";
import { type PriceComparison, comparable, getPriceComparison } from "@/lib/price-compare";

/** The home's data, or `null` when the API failed (the server log says why). */
type HomeAnswer = Promise<HomeData | null>;

function loadHome(lang: Locale): HomeAnswer {
  return getHome(lang).catch((error: unknown) => {
    console.error("home: GET /v1/home failed", error);
    return null;
  });
}

/**
 * The public home, for a signed-out visitor (story 11-07 gives the signed-in reader the connected home).
 * Only what helps someone buy (owner, 01/01/2027): books with their price, the same book at several
 * prices, the money that waits, real bookshops. Sellers get one line at the end. The data sections stream
 * in with their own loading, little-data and failure states; the comparison is left out without a good book.
 */
export function PublicHome({ lang = DEFAULT_LOCALE }: { lang?: Locale }) {
  const home = loadHome(lang);
  const discover = getDiscover(lang);
  const comparison = getPriceComparison(discover, lang);
  const windows = getShopWindows(home, lang);
  const t = useTranslations("home.blocks");
  return (
    <>
      <Hero />
      <Suspense fallback={<PicksLoading />}>
        <PicksData home={home} discover={discover} />
      </Suspense>
      <Suspense fallback={null}>
        <CompareData comparison={comparison} />
      </Suspense>
      <MoneyPromise />
      <Suspense fallback={<BookshopsLoading />}>
        <BookshopsData windows={windows} />
      </Suspense>
      <HomeBlocks
        label={t("label")}
        names={{ "accueil-titre": t("search"), "a-lire": t("picks"), comparer: t("prices"), argent: t("money"), libraires: t("shops") }}
      />
    </>
  );
}

function PicksData({ home, discover }: { home: HomeAnswer; discover: Promise<DiscoverAnswer> }) {
  const shelves = use(discover);
  return <Picks arrivals={use(home)?.arrivals ?? null} discover={shelves.ok ? shelves.data : null} compared={comparable(shelves)[0]?.slug} />;
}

function CompareData({ comparison }: { comparison: Promise<PriceComparison | null> }) {
  const found = use(comparison);
  return found ? <Compare comparison={found} /> : null;
}

function BookshopsData({ windows }: { windows: Promise<ShopWindow[] | null> }) {
  return <Bookshops shops={use(windows)} />;
}
