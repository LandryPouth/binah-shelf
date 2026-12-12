import type { HomeData } from "@binah/openapi-client";
import { Suspense, use } from "react";
import { Arrivals, ArrivalsLoading } from "@/components/home/arrivals";
import { Bookshops, BookshopsLoading } from "@/components/home/bookshops";
import { Hero } from "@/components/home/hero";
import { HeroShelf, HeroShelfLoading } from "@/components/home/hero-shelf";
import { HowItWorks } from "@/components/home/how-it-works";
import { PhaseTwo } from "@/components/home/phase-two";
import { Principle } from "@/components/home/principle";
import { SellerCall } from "@/components/home/seller-call";
import { getHome } from "@/lib/home";
import type { Metadata } from "next";
import { pageAlternates } from "@/lib/seo";

/** The home's data, or `null` when the API failed (the server log says why). */
type HomeAnswer = Promise<HomeData | null>;

function loadHome(): HomeAnswer {
  return getHome().catch((error: unknown) => {
    console.error("home: GET /v1/home failed", error);
    return null;
  });
}

/**
 * The public home (boards Main and Accueil-mobile), signed out and, until epic 11 builds
 * the connected home, signed in too. One API call feeds the data sections, streamed in:
 * the static sections render at once, each data section shows its placeholders while the
 * call runs, then its data, its drawn fallback for little or no data, or — the API down —
 * the error state in its place (shelf, arrivals, shops). Never an empty box.
 */
/** Canonical and hreflang alternates (story 12-03); the title is the layout's. */
export function generateMetadata(): Promise<Metadata> {
  return pageAlternates("/");
}

export default function HomePage() {
  const home = loadHome();
  return (
    <>
      <Hero
        shelf={
          <Suspense fallback={<HeroShelfLoading />}>
            <ShelfData home={home} />
          </Suspense>
        }
      />
      <Suspense fallback={<ArrivalsLoading />}>
        <ArrivalsData home={home} />
      </Suspense>
      <Suspense fallback={<Principle example={null} loading />}>
        <PrincipleData home={home} />
      </Suspense>
      <HowItWorks />
      <Suspense fallback={<BookshopsLoading />}>
        <BookshopsData home={home} />
      </Suspense>
      <PhaseTwo />
      <SellerCall />
    </>
  );
}

function ShelfData({ home }: { home: HomeAnswer }) {
  const data = use(home);
  return <HeroShelf books={data?.shelf ?? null} failed={data === null} />;
}

function ArrivalsData({ home }: { home: HomeAnswer }) {
  return <Arrivals arrivals={use(home)?.arrivals ?? null} />;
}

function PrincipleData({ home }: { home: HomeAnswer }) {
  return <Principle example={use(home)?.example ?? null} />;
}

/** No shop at all: the section is left out (the arrivals already invite bookshops). */
function BookshopsData({ home }: { home: HomeAnswer }) {
  const data = use(home);
  if (data === null) return <Bookshops stores={null} />;
  return data.stores.length > 0 ? <Bookshops stores={data.stores} /> : null;
}
