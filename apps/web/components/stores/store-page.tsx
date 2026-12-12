import type { CopyResults, PublicStore } from "@binah/openapi-client";
import { EmptyState } from "@binah/ui/components/states";
import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { ShopWords } from "@/components/catalog/shop-words";
import { eyebrowClass } from "@/components/home/section-head";
import { initialsOf } from "@/lib/initials";
import { ShareStore } from "./share-store";
import { StoreShelf } from "./store-shelf";
import { StoreCover } from "./storefront";

/** « novembre 2026 »: the month of `since` (`2026-11-01`), read as the date it names. */
export function monthYear(since: string): string {
  return new Intl.DateTimeFormat("fr", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${since}T00:00:00Z`));
}

/**
 * A shop's page (story 03-05, boards Boutique and Boutique-mobile): the cover and the shop's
 * card (glass, over the cover), the « En stock » figure, « Le rayon », then « À propos » and
 * « Retrait à la boutique » when the shop wrote them. Left out for lack of data: « Suivre » and
 * the clips (Phase 2), preparation, delivery and pickup prices (epic 07),
 * returns (epic 09).
 *
 * `shelf`: the search's first page of the shop's copies; `"empty"` when it has none in stock
 * (« Pas encore de livres en rayon. », board Etats); null when the search could not be read.
 */
export function StorePage({ store, cityName, shelf }: { store: PublicStore; cityName: string; shelf: CopyResults | "empty" | null }) {
  const t = useTranslations("stores");
  const storefront = useTranslations("storefront");
  // « À propos » (story 03-07) once the shop wrote one; its sentence until then. When the shop
  // wrote both, the sentence sits in the header card, translated with its own label (story 12-06).
  const about = store.about ?? store.tagline;
  const headerTagline = store.about ? store.tagline : null;
  const place = t("place", { district: store.district, city: cityName });
  const since = monthYear(store.since);
  return (
    <article data-slot="store-page" className="pt-0 desktop:pt-6">
      <header>
        <StoreCover slug={store.slug} />
        <div className="glass relative z-[1] mx-3 -mt-[70px] flex flex-wrap items-center gap-[18px] rounded-dialog p-[18px] desktop:mx-10 desktop:-mt-[110px] desktop:gap-[22px] desktop:rounded-sheet desktop:px-7 desktop:py-[26px]">
          <span
            aria-hidden="true"
            className="inline-flex size-16 shrink-0 items-center justify-center rounded-full bg-sky font-serif text-[22px] text-ink desktop:size-[84px] desktop:text-[28px]"
          >
            {initialsOf(store.name)}
          </span>
          <div className="min-w-0 flex-[1_1_260px]">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="min-w-0 font-serif text-[34px] leading-none font-normal break-words text-ink desktop:text-5xl">{store.name}</h1>
              <span className="inline-flex h-[26px] items-center gap-1 rounded-full bg-ok-soft px-2.5 text-xs font-semibold whitespace-nowrap text-ok">
                <Check aria-hidden="true" size={13} strokeWidth={2.4} />
                {t("page.verified")}
              </span>
            </div>
            <p className="mt-1.5 text-[14.5px] text-ink-2 desktop:text-base">
              {store.activityType
                ? t("page.facts", { kind: t(`activityTypes.${store.activityType}`), place, since })
                : t("page.factsNoKind", { place, since })}
            </p>
            {headerTagline ? (
              <ShopWords field={headerTagline} slot="store-tagline" className="mt-2 text-[14.5px] break-words text-ink desktop:text-base" />
            ) : null}
          </div>
          <ShareStore name={store.name} />
        </div>
      </header>

      <section aria-label={t("page.stock")} className="pt-[34px]">
        <div className="max-w-[320px] border-t-2 border-ink pt-[18px]">
          <p className={eyebrowClass}>{t("page.stock")}</p>
          <p className="mt-1 font-serif text-[34px] leading-tight text-ink">{t("page.stockCount", { count: store.inStock })}</p>
          {store.inStock > 0 ? <p className="text-[12.5px] text-muted">{t("page.stockUsed", { count: store.usedInStock })}</p> : null}
        </div>
      </section>

      {shelf === "empty" ? (
        <section aria-labelledby="store-shelf" className="pt-12 desktop:pt-[60px]">
          <EmptyState art="empty" label={t("page.emptyLabel")} title={<span id="store-shelf">{t("page.empty")}</span>} description={t("page.emptyDescription")} />
        </section>
      ) : (
        <StoreShelf slug={store.slug} name={store.name} initial={shelf} />
      )}

      {about || store.address || store.hours ? (
        <section className="grid gap-9 pt-16 pb-16 desktop:grid-cols-2 desktop:gap-14 desktop:pt-[70px] desktop:pb-[100px]">
          {about ? (
            <div>
              <h2 className="font-serif text-[30px] leading-tight font-normal text-ink desktop:text-[40px]">{t("page.about")}</h2>
              {/* The shop's own words, in the reader's language when translated (story 12-06). */}
              <ShopWords field={about} className="mt-3.5 text-base break-words whitespace-pre-line text-ink-2" />
            </div>
          ) : null}
          {store.address || store.hours ? (
            <div className="border-t-2 border-ink pt-[18px]">
              <h2 className="text-xs font-semibold tracking-[0.1em] text-muted uppercase">{t("page.pickup")}</h2>
              {store.address ? (
                <>
                  <p className="mt-3.5 text-[15px] break-words text-ink">{store.address}</p>
                  <p className="mt-1 text-[13.5px] text-muted">{place}</p>
                </>
              ) : null}
              {store.hours ? (
                <p className="mt-3.5 text-[14px] break-words text-ink-2">
                  <span className="block text-[12.5px] text-muted">{storefront("public.hours")}</span>
                  {store.hours}
                </p>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : (
        <div className="pb-16 desktop:pb-[100px]" />
      )}
    </article>
  );
}
