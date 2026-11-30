import type { HomeData } from "@binah/openapi-client";
import { Rail, RailItem } from "@binah/ui/components/rail";
import { EmptyState } from "@binah/ui/components/states";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ListingCard } from "@/components/catalog/listing-card";
import { routes } from "@/lib/navigation";
import { HomeError } from "./home-error";
import { SectionHead } from "./section-head";

/**
 * « Arrivés cette semaine » (board Main): a rail of the newest copies in stock, one per
 * book, each the listing card of the search naming its shop. Fewer than 4 this week: the
 * API sends the latest ones and the title becomes « Derniers arrivés ». No copy at all:
 * the invitation to bookshops. The API down: the error state, in its place.
 */
export function Arrivals({ arrivals }: { arrivals: HomeData["arrivals"] | null }) {
  const t = useTranslations("home.arrivals");
  return (
    <section id="semaine" aria-labelledby="arrivages" className="scroll-mt-24 pt-20 pb-10 desktop:pt-[110px]">
      {arrivals === null ? (
        <HomeError titleId="arrivages" />
      ) : arrivals.items.length === 0 ? (
        <EmptyState
          linkAs={Link}
          label={t("empty.label")}
          title={<span id="arrivages">{t("empty.title")}</span>}
          description={t("empty.description")}
          actions={[{ href: routes.seller, label: t("empty.action"), variant: "accent" }]}
        />
      ) : (
        <>
          <SectionHead
            id="arrivages"
            eyebrow={arrivals.thisWeek ? t("week") : t("latest")}
            title={t.rich("title", { br: () => <br /> })}
            more={{ href: routes.search, label: t("all") }}
          />
          <Rail aria-label={t("rail")} className="-mx-[18px] scroll-px-[18px] px-[18px] desktop:mx-0 desktop:scroll-px-0 desktop:px-0">
            {arrivals.items.map((item) => (
              <RailItem key={item.listingId} className="w-[150px] desktop:w-[196px]">
                <ListingCard item={item} layout="tile" />
              </RailItem>
            ))}
          </Rail>
        </>
      )}
    </section>
  );
}
