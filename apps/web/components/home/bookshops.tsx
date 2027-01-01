import { buttonVariants } from "@binah/ui/components/button";
import { SlideRow } from "@binah/ui/components/slide-row";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@binah/ui/components/tabs";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { routes } from "@/lib/navigation";
import type { ShopWindow } from "@/lib/shop-windows";
import { HomeError } from "./home-error";
import { MoreLink, fullBleed, fullScreen, homeTitle, homeBlock } from "./home-section";
import { placeholder } from "./placeholder";
import { ShopFront } from "./shop-front";

/** The names beside the shopfront on a wide screen, above it on the others. The front takes all the height that is left. */
const STREET = "flex grow flex-col gap-4 max-desktop:[@media(max-height:700px)]:gap-1 desktop:gap-6 xl:grid xl:grid-cols-[minmax(0,430px)_minmax(0,1fr)] xl:gap-x-[clamp(40px,5vw,88px)]";
/** The shop stands at the foot of its column, on the band under it. */
const FRONT = "min-w-0 xl:-mr-(--side) xl:pr-10";

/**
 * Real shops with copies in stock, at most 6 (the day's turn, chosen by the API): their names on one side, and the
 * front of the chosen one: its sign, its awning, books it really sells at the price it asks, and its door, which leads in.
 * It stands on the sellers' band as on a pavement. A visitor looks into each shop without leaving the page. The section ends with the line for whoever sells books. No shop: that
 * line alone. `null` (the API down): the error state above it.
 */
export function Bookshops({ shops }: { shops: ShopWindow[] | null }) {
  const t = useTranslations("home.stores");
  if (shops === null)
    return (
      <BookshopsSection>
        <HomeError titleId="libraires" />
      </BookshopsSection>
    );
  if (shops.length === 0) return <BookshopsSection />;
  return (
    <BookshopsSection>
      <Tabs orientation="vertical" defaultValue={shops[0]!.slug} className={STREET}>
        <div className="flex flex-col xl:justify-center xl:pb-5">
          <StreetHead />
          {/* One line of names that slides on a phone; all of them in view on the others. */}
          <SlideRow phoneOnly edge="page" className="mt-2 max-desktop:-mx-(--side) xl:mt-[3.4svh]" viewportClassName="desktop:overflow-visible">
            <TabsList variant="line" aria-label={t("choose")} className="h-auto w-full items-baseline justify-start gap-x-5 gap-y-0 p-0 group-data-vertical/tabs:flex-row desktop:flex-wrap xl:flex-nowrap xl:gap-0 xl:group-data-vertical/tabs:flex-col">
              {shops.map(({ slug, name, district }) => (
                <TabsTrigger
                  key={slug}
                  value={slug}
                  className="group/name h-auto min-h-11 w-auto xl:min-h-9 flex-none items-baseline justify-start gap-4 rounded-sm border-0 p-0 font-serif text-[21px] font-normal text-muted after:hidden hover:text-ink data-[state=active]:text-accent-strong group-data-vertical/tabs:w-auto desktop:text-[26px] xl:rounded-none xl:border-b xl:border-line xl:py-[min(12px,1.1svh)] xl:text-[clamp(24px,3.5svh,34px)] xl:leading-[1.15] xl:group-data-vertical/tabs:w-full xl:group-data-vertical/tabs:justify-between"
                >
                  <span className="truncate motion-safe:transition-[translate] motion-safe:duration-300 motion-safe:ease-(--ease-spring) xl:group-data-[state=active]/name:translate-x-3">{name}</span>
                  <span className="font-sans text-sm text-muted max-xl:hidden">{district}</span>
                </TabsTrigger>
              ))}
            </TabsList>
          </SlideRow>
          <div className="max-xl:hidden xl:mt-[2svh]">
            <MoreLink href={routes.stores}>{t("all")}</MoreLink>
          </div>
        </div>
        {shops.map((shop, index) => (
          <TabsContent key={shop.slug} value={shop.slug} tabIndex={-1} className={cn("flex text-base", FRONT)}>
            <ShopFront shop={shop} index={index} />
          </TabsContent>
        ))}
      </Tabs>
    </BookshopsSection>
  );
}

/** The title and, where the names stand above the front, the way to every shop. */
function StreetHead() {
  const t = useTranslations("home.stores");
  return (
    <div className="relative flex items-end justify-between gap-x-8">
      <h2 id="libraires" className={cn("text-ink max-desktop:max-w-[5.7em]", homeTitle)}>
        {t("title")}
      </h2>
      {/* On a phone, at the end of the title's first line: the second is the longer. */}
      <div className="max-desktop:absolute max-desktop:-top-1 max-desktop:right-0 xl:hidden">
        <MoreLink href={routes.stores}>{t("all")}</MoreLink>
      </div>
    </div>
  );
}

/** While the shops and their books load: the head, and the places of the names and of the window. */
export function BookshopsLoading() {
  const t = useTranslations("home");
  return (
    <BookshopsSection>
      <output className={STREET}>
        <span className="sr-only">{t("loading")}</span>
        <div className="flex flex-col xl:justify-center xl:pb-10">
          <StreetHead />
          <div aria-hidden="true" data-slot="placeholder" className="mt-5 flex flex-wrap gap-x-5 gap-y-4 xl:mt-[5svh] xl:flex-col xl:gap-7">
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index} className={cn("h-7 w-32 rounded-full xl:w-3/5", placeholder)} />
            ))}
          </div>
        </div>
        <div aria-hidden="true" data-slot="placeholder" className={cn("min-h-[340px]", FRONT, placeholder)} />
      </output>
    </BookshopsSection>
  );
}

function BookshopsSection({ children }: { children?: ReactNode }) {
  return (
    <section
      {...homeBlock}
      aria-labelledby={children ? "libraires" : "vendre"}
      className={cn(
        fullBleed,
        fullScreen,
        // The words for sellers are the block's own foot: nothing under them but the footer.
        "overflow-x-clip px-(--side) pb-0 max-desktop:[@media(max-height:700px)]:pb-0 desktop:pb-0",
      )}
    >
      {/* A tall phone: what is left over goes above the title too, not only under the names. */}
      <div className="flex grow flex-col max-desktop:pt-[clamp(0px,calc((100svh-764px)*0.45),48px)]">{children}</div>
      <SellerLine />
    </section>
  );
}

/**
 * The ground the shop window stands on, from one edge of the screen to the other: it parts the shops from the footer, and
 * carries the word to bookshops, one line, since most visitors come to buy. When the seller is paid, no rate (08-03).
 */
function SellerLine() {
  const t = useTranslations("home.seller");
  return (
    <div className="-mx-(--side) flex items-center justify-between gap-x-4 desktop:flex-wrap desktop:gap-x-12 desktop:gap-y-3 border-y border-line-strong bg-mist px-(--side) pt-4 pb-[calc(var(--tab-bar)+16px)] max-desktop:[@media(max-height:700px)]:pt-2.5 max-desktop:[@media(max-height:700px)]:pb-[calc(var(--tab-bar)+6px)] desktop:py-[max(22px,3.4svh)]">
      <div>
        <h2 id="vendre" className="font-serif text-[19px] leading-tight text-balance text-ink desktop:text-[36px]">
          {t("title")}
        </h2>
        <p className="mt-2 max-w-[62ch] text-pretty text-ink-2 max-desktop:hidden">{t("body")}</p>
      </div>
      <Link href={routes.sell} className={buttonVariants({ variant: "ink", className: "h-12 shrink-0 rounded-full px-4.5 text-[14.5px] no-underline desktop:px-6 desktop:text-[15px]" })}>
        {t("action")}
      </Link>
    </div>
  );
}
