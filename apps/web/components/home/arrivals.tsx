import type { HomeData } from "@binah/openapi-client";
import { buttonVariants } from "@binah/ui/components/button";
import { Rail, RailItem } from "@binah/ui/components/rail";
import { EmptyState } from "@binah/ui/components/states";
import { cn } from "@binah/ui/lib/utils";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { BookCard } from "@/components/catalog/book-card";
import { routes } from "@/lib/navigation";
import { HomeError } from "./home-error";
import { placeholder } from "./placeholder";
import { SectionHead } from "./section-head";

/** Books that fill the rail's row on desktop; fewer, and the row ends with the bookshops' tile. */
export const ARRIVALS_ROW = 6;

const TILE = "w-[150px] desktop:w-[196px]";
const RAIL_FRAME = "-mx-[18px] desktop:mx-0";
/** The same room in the loading row, which does not slide. */
const RAIL_SCROLL = "px-[18px] desktop:px-0";
const RAIL = cn(RAIL_FRAME, RAIL_SCROLL);

/**
 * « Arrivés cette semaine » (board Main): a rail of the books with the newest copies in stock,
 * each once as the search's book card (« 2 boutiques · dès 7 500 F », story 04-10), dated by its
 * newest copy. Fewer than 4 this week: the
 * API sends the latest ones and the title becomes « Derniers arrivés ». Fewer than a row
 * (6): the row ends with a tile inviting bookshops, stretched to the row's end, so the rail
 * never stops half way. No copy at all: the invitation to bookshops. The API down: the
 * error state, in its place.
 */
export function Arrivals({ arrivals }: { arrivals: HomeData["arrivals"] | null }) {
  const t = useTranslations("home.arrivals");
  return (
    <ArrivalsSection>
      {arrivals === null ? (
        <HomeError titleId="arrivages" />
      ) : arrivals.items.length === 0 ? (
        <EmptyState
          linkAs={Link}
          label={t("empty.label")}
          title={<span id="arrivages">{t("empty.title")}</span>}
          description={t("empty.description")}
          actions={[{ href: routes.sell, label: t("empty.action"), variant: "accent" }]}
        />
      ) : (
        <>
          <ArrivalsHead eyebrow={arrivals.thisWeek ? t("week") : t("latest")} />
          <Rail aria-label={t("rail")} className={RAIL_FRAME} edge="page">
            {arrivals.items.map((item) => (
              <RailItem key={item.slug} className={TILE}>
                <BookCard book={item} layout="tile" />
              </RailItem>
            ))}
            {arrivals.items.length < ARRIVALS_ROW ? (
              <RailItem data-slot="arrivals-invite" className={cn(TILE, "grow!")}>
                <BookshopsTile />
              </RailItem>
            ) : null}
          </Rail>
        </>
      )}
    </ArrivalsSection>
  );
}

/** While the home's data loads: the section's title, and a row of books drawn as placeholders. */
export function ArrivalsLoading() {
  const t = useTranslations("home");
  return (
    <ArrivalsSection>
      <ArrivalsHead eyebrow={<span aria-hidden="true" className={cn("inline-block h-3 w-40 rounded-full align-middle", placeholder)} />} />
      <output className={cn("flex gap-4 overflow-hidden", RAIL)}>
        <span className="sr-only">{t("loading")}</span>
        {Array.from({ length: ARRIVALS_ROW }, (_, index) => (
          <div key={index} aria-hidden="true" data-slot="placeholder" className={cn("flex-none", TILE)}>
            <div className={cn("aspect-[2/3] rounded-r-cover", placeholder)} />
            <div className={cn("mt-3 h-4 w-4/5 rounded-full", placeholder)} />
            <div className={cn("mt-2 h-3 w-3/5 rounded-full", placeholder)} />
          </div>
        ))}
      </output>
    </ArrivalsSection>
  );
}

function ArrivalsSection({ children }: { children: ReactNode }) {
  return (
    <section id="semaine" aria-labelledby="arrivages" className="scroll-mt-24 pt-20 pb-10 desktop:pt-[110px]">
      {children}
    </section>
  );
}

function ArrivalsHead({ eyebrow }: { eyebrow: ReactNode }) {
  const t = useTranslations("home.arrivals");
  return <SectionHead id="arrivages" eyebrow={eyebrow} title={t.rich("title", { br: () => <br /> })} more={{ href: routes.search, label: t("all") }} />;
}

/**
 * The end of a short row: the place where the next copies will stand, outlined as a cover,
 * and the invitation to bookshops. An action, never a made-up copy.
 */
function BookshopsTile() {
  const t = useTranslations("home.arrivals.tile");
  return (
    <div className="flex flex-col desktop:flex-row desktop:items-center desktop:gap-8">
      <div aria-hidden="true" className="aspect-[2/3] w-full shrink-0 rounded-r-cover border-[1.5px] border-dashed border-muted desktop:w-[196px]" />
      <div className="mt-3 desktop:mt-0 desktop:max-w-[360px]">
        <p className="font-serif text-lg leading-tight text-ink desktop:text-[28px]">{t("title")}</p>
        <p className="mt-1.5 hidden text-sm text-muted desktop:block">{t("body")}</p>
        <Link
          href={routes.sell}
          className={buttonVariants({ variant: "ink", className: "mt-3 h-11 px-4 text-[13.5px] no-underline desktop:mt-5 desktop:h-[46px] desktop:px-[22px] desktop:text-[14.5px]" })}
        >
          {t("action")}
        </Link>
      </div>
    </div>
  );
}
