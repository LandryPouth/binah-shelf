import type { City, PublicStoreList, PublicStoreListItem } from "@binah/openapi-client";
import { COMMISSION_RATE_PERCENT } from "@binah/shared";
import { buttonVariants } from "@binah/ui/components/button";
import { ScrollArea } from "@binah/ui/components/scroll-area";
import { EmptyState } from "@binah/ui/components/states";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { Check } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { ShopWordsLine } from "@/components/catalog/shop-words";
import { eyebrowClass, sectionTitleClass } from "@/components/home/section-head";
import { initialsOf } from "@/lib/initials";
import { routes } from "@/lib/navigation";
import { NO_STORES_FILTERS, STORE_CHIPS, storeHref, type StoresFilters, storesHref } from "@/lib/stores";
import { Storefront } from "./storefront";

/** A chip of board Libraires (`.chip`, `.chip.on`): a link that sets or clears one filter. */
const chip = "inline-flex h-[34px] shrink-0 items-center rounded-full px-3.5 text-[13px] font-medium whitespace-nowrap no-underline";
const chipOff = "text-ink-2 ring-1 ring-line-strong ring-inset hover:bg-surface";
const chipOn = "bg-ink text-paper";

/**
 * `/stores` (story 03-05, boards Libraires and Libraires-mobile): the head, the chips, one
 * entry per approved shop, and the call to booksellers. Only true figures: no followers,
 * delivery modes or preparation delays (Phase 2, epic 07), no map (Phase 2).
 */
export function StoresView({ filters, data }: { filters: StoresFilters; data: PublicStoreList }) {
  const t = useTranslations("stores.list");
  return (
    <>
      <header className="pt-4 pb-6 desktop:pt-12 desktop:pb-[30px]">
        <p className={eyebrowClass}>
          <StoresCount filters={filters} count={data.items.length} />
        </p>
        <h1 className={cn("mt-3 text-ink", sectionTitleClass)}>{t("title")}</h1>
        <p className="mt-3.5 max-w-[560px] text-ink-2 desktop:text-base">{t("lead")}</p>
      </header>
      <StoreChips filters={filters} cities={data.cities} />
      <section aria-label={t("results")} className="pb-16 desktop:pb-[90px]">
        {data.items.length > 0 ? (
          <ul className="grid grid-cols-2 gap-x-3.5 gap-y-9 desktop:grid-cols-4 desktop:gap-x-6 desktop:gap-y-12">
            {data.items.map((store) => (
              <li key={store.slug} className="min-w-0">
                <StoreEntry store={store} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            linkAs={Link}
            art="empty"
            label={t("none.label")}
            title={t("none.title")}
            description={t("none.description")}
            actions={hasFilter(filters) ? [{ href: routes.stores, label: t("none.action"), variant: "ink" }] : []}
          />
        )}
      </section>
      <SellCall />
    </>
  );
}

/**
 * « 9 boutiques vérifiées »: with no filter, every approved shop. With filters, says what it
 * counts: « 1 boutique vérifiée à Douala · Occasion ».
 */
function StoresCount({ filters, count }: { filters: StoresFilters; count: number }) {
  const t = useTranslations("stores.list");
  const tFilters = useTranslations("search.filters");
  const head = filters.city ? t("eyebrowIn", { count, city: tFilters(`cities.${filters.city}`) }) : t("eyebrow", { count });
  const chips = STORE_CHIPS.filter(({ filter }) => chipIsOn(filter, filters));
  return [head, ...chips.map(({ key }) => t(`chips.${key}`))].join(" · ");
}

/** Whether every filter of a chip is the one in force. */
const chipIsOn = (filter: Partial<StoresFilters>, filters: StoresFilters) =>
  Object.entries(filter).every(([name, value]) => filters[name as keyof StoresFilters] === value);

const hasFilter = (filters: StoresFilters) => Object.values(filters).some((value) => value !== null);

/**
 * « Toutes », the cities that have shops (« Yaoundé · 2 », the other filters applied), then
 * « Neuf », « Occasion », « Scolaire ». A city and a condition are each one at a time; tapping
 * the current one clears it. One line that scrolls sideways on a phone.
 */
function StoreChips({ filters, cities }: { filters: StoresFilters; cities: PublicStoreList["cities"] }) {
  const t = useTranslations("stores.list");
  const tFilters = useTranslations("search.filters");
  const shown: { city: City; count: number }[] =
    filters.city && !cities.some((entry) => entry.city === filters.city) ? [...cities, { city: filters.city, count: 0 }] : cities;
  const chips = [
    { key: "all", label: t("all"), on: !hasFilter(filters), href: storesHref(NO_STORES_FILTERS) },
    ...shown.map(({ city, count }) => ({
      key: city,
      label: t("city", { city: tFilters(`cities.${city}`), count }),
      on: filters.city === city,
      href: storesHref({ ...filters, city: filters.city === city ? null : city }),
    })),
    ...STORE_CHIPS.map(({ key, filter }) => {
      const on = chipIsOn(filter, filters);
      const cleared = Object.fromEntries(Object.keys(filter).map((name) => [name, null]));
      return { key, label: t(`chips.${key}`), on, href: storesHref({ ...filters, ...(on ? cleared : filter) }) };
    }),
  ];
  return (
    <nav aria-label={t("filters")} className="-mx-[18px] mb-7 desktop:mx-0">
      <ScrollArea orientation="horizontal" className="w-full" viewportClassName="px-[18px] py-1 desktop:px-0">
        <ul className="flex gap-2 desktop:flex-wrap">
          {chips.map(({ key, label, on, href }) => (
            <li key={key} className="shrink-0">
              <Link href={href} aria-current={on ? "true" : undefined} className={cn(chip, focusRing, on ? chipOn : chipOff)}>
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </ScrollArea>
    </nav>
  );
}

/** One shop on the shelf (`.k .scard`, no frame): its storefront, initials, name, place, specialities, stock. */
function StoreEntry({ store }: { store: PublicStoreListItem }) {
  const t = useTranslations("stores");
  const tFilters = useTranslations("search.filters");
  return (
    <Link href={storeHref(store.slug)} data-slot="store" className={cn("group block rounded-sm text-ink no-underline", focusRing)}>
      <Storefront slug={store.slug} />
      <div className="flex items-center gap-2.5 pt-4">
        <span aria-hidden="true" className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-sky text-[13px] font-semibold text-ink">
          {initialsOf(store.name)}
        </span>
        <span className="min-w-0">
          <span className="block font-semibold break-words">{store.name}</span>
          <span className="block text-[12.5px] text-muted">{t("place", { district: store.district, city: tFilters(`cities.${store.city}`) })}</span>
        </span>
      </div>
      {store.tagline ? (
        <span className="mt-3 block text-[13.5px] break-words text-ink-2">
          {/* Its sentence, translated once its page was read in this language (story 12-06: the list never waits on the translator). */}
          <ShopWordsLine field={store.tagline} className="block" />
        </span>
      ) : null}
      {store.specialities.length > 0 ? (
        <p className="mt-3 text-[13px] text-ink-2">{store.specialities.map((speciality) => t(`specialities.${speciality}`)).join(" · ")}</p>
      ) : null}
      <p className="mt-2.5 font-mono text-[12.5px] text-muted">{t("list.count", { count: store.inStock })}</p>
      <p className="mt-3.5 flex items-center gap-1 border-t border-line pt-3 text-[11.5px] font-semibold text-ok">
        <Check aria-hidden="true" size={14} strokeWidth={2.2} />
        {t("list.verified")}
      </p>
    </Link>
  );
}

/** « Vous tenez une librairie ou un stand ? » → `/sell`, at the rate of rule A1 (not the board's 5 %). */
function SellCall() {
  const t = useTranslations("stores.list.call");
  return (
    <section aria-labelledby="stores-call" className="mb-16 flex flex-col gap-6 border-t-2 border-ink pt-[18px] desktop:mb-[90px] desktop:flex-row desktop:items-center desktop:justify-between">
      <div className="max-w-[620px]">
        <h2 id="stores-call" className="font-serif text-[30px] leading-tight font-normal text-ink desktop:text-[40px]">
          {t("title")}
        </h2>
        <p className="mt-2 text-ink-2">{t("body", { rate: COMMISSION_RATE_PERCENT })}</p>
      </div>
      <Link href={routes.sell} className={buttonVariants({ variant: "ink", className: "h-12 self-start px-[22px] text-[14.5px] no-underline desktop:self-auto" })}>
        {t("action")}
      </Link>
    </section>
  );
}
