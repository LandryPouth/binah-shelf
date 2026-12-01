import type { SearchFacetCount } from "@binah/openapi-client";
import { SEARCH_FILTERS } from "@binah/shared";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { type SearchAddress, searchAddressHref } from "@/lib/search";

/**
 * The rayons of board Recherche (decision of 01/12/2026): « Tout » first, then the seven,
 * each a link to the same search narrowed to it, with what it would leave (the other filters
 * applied). A rayon that would leave nothing stays listed, greyed with its 0 (the reader sees
 * why). Large serif words that wrap on a computer and scroll sideways on a phone.
 */
export function RayonChips({ address, counts }: { address: SearchAddress; counts: SearchFacetCount[] }) {
  const t = useTranslations("search.filters");
  const countOf = (value: string) => counts.find((entry) => entry.value === value)?.count ?? 0;
  const chip = "shrink-0 font-serif text-[26px] leading-none no-underline desktop:text-[34px]";
  const on = "text-ink underline decoration-2 underline-offset-[6px]";
  const rayons = [
    { key: "all", rayon: null, label: t("all"), count: null },
    ...SEARCH_FILTERS.rayons.map((rayon) => ({ key: rayon, rayon, label: t(`rayonChips.${rayon}`), count: countOf(rayon) })),
  ];
  return (
    // One line that scrolls sideways at every width: beside the filters' column, in the head held
    // under the nav, a second line would take the books' room.
    <nav aria-label={t("rayons")} className="-mx-[18px] mt-6 desktop:mx-0 desktop:mt-5">
      <ul className="flex items-baseline gap-[18px] overflow-x-auto px-[18px] pt-1 pb-2 whitespace-nowrap [scrollbar-width:none] *:shrink-0 desktop:gap-7 desktop:px-0">
        {rayons.map(({ key, rayon, label, count }) => {
          const current = address.rayon === rayon;
          const name = rayon ? t(`rayonNames.${rayon}`) : label;
          const sup =
            count === null ? null : (
              <sup className="ml-1 font-sans text-xs text-muted tabular-nums" aria-hidden="true">
                {count}
              </sup>
            );
          const described = count === null ? name : `${name}, ${t("rayonCount", { count })}`;
          if (count === 0 && !current)
            return (
              <li key={key}>
                <span aria-disabled="true" aria-label={described} className={cn(chip, "text-line-strong")}>
                  {label}
                  {sup}
                </span>
              </li>
            );
          return (
            <li key={key}>
              <Link
                href={searchAddressHref({ ...address, rayon })}
                aria-current={current ? "page" : undefined}
                aria-label={described}
                className={cn(chip, focusRing, current ? on : "text-muted hover:text-ink")}
              >
                {label}
                {sup}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
