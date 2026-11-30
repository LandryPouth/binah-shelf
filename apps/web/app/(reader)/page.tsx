import type { HomeData } from "@binah/openapi-client";
import { Arrivals } from "@/components/home/arrivals";
import { Bookshops } from "@/components/home/bookshops";
import { Hero } from "@/components/home/hero";
import { HowItWorks } from "@/components/home/how-it-works";
import { PhaseTwo } from "@/components/home/phase-two";
import { Principle } from "@/components/home/principle";
import { SellerCall } from "@/components/home/seller-call";
import { getHome } from "@/lib/home";

/**
 * The public home (boards Main and Accueil-mobile), signed out and, until epic 11 builds
 * the connected home, signed in too. One API call feeds the data sections; each has its
 * own fallback, so none is ever an empty box. The API down: the static sections still
 * render, and the error state takes the arrivals' place.
 */
export default async function HomePage() {
  let home: HomeData | null = null;
  try {
    home = await getHome();
  } catch {
    home = null;
  }
  return (
    <>
      <Hero shelf={home?.shelf ?? null} />
      <Arrivals arrivals={home?.arrivals ?? null} />
      <Principle example={home?.example ?? null} />
      <HowItWorks />
      {home && home.stores.length > 0 ? <Bookshops stores={home.stores} /> : null}
      <PhaseTwo />
      <SellerCall />
    </>
  );
}
