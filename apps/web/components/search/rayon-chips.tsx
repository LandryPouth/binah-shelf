import type { SearchFacetCount } from "@binah/openapi-client";
import { SEARCH_FILTERS } from "@binah/shared";
import { ScrollArea } from "@binah/ui/components/scroll-area";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { type SearchAddress, searchAddressHref } from "@/lib/search";

/**
 * The rayons (approved design, story 06-02): the last row of the results band, sans tabs whose
 * current one is underlined right on the band's border. « Tout » first, then the rayons with
 * copies, then the empty ones, greyed and not links (the reader sees why), each with what it
 * would leave (the other filters applied). One line, which scrolls sideways when it must.
 */
export function RayonChips({ address, counts }: { address: SearchAddress; counts: SearchFacetCount[] }) {
  const t = useTranslations("search.filters");
  const countOf = (value: string) => counts.find((entry) => entry.value === value)?.count ?? 0;
  const tab = "relative inline-flex h-[39px] shrink-0 items-baseline gap-[5px] pt-2 text-[14.5px] no-underline";
  const all = SEARCH_FILTERS.rayons.map((rayon) => ({ key: rayon, rayon, label: t(`rayonChips.${rayon}`), count: countOf(rayon) }));
  const rayons = [
    { key: "all", rayon: null, label: t("all"), count: null },
    // Those with copies keep their order; the empty ones, unless current, go last.
    ...all.filter(({ count, rayon }) => count > 0 || address.rayon === rayon),
    ...all.filter(({ count, rayon }) => count === 0 && address.rayon !== rayon),
  ];
  return (
    <nav aria-label={t("rayons")} className="-mx-[18px] desktop:mx-0">
      <ScrollArea orientation="horizontal" className="w-full" viewportClassName="px-[18px] desktop:px-0">
        <ul className="flex gap-5 whitespace-nowrap desktop:gap-6">
          {rayons.map(({ key, rayon, label, count }) => {
            const current = address.rayon === rayon;
            const name = rayon ? t(`rayonNames.${rayon}`) : label;
            const sup =
              count === null || current || count === 0 ? null : (
                <sup className="relative bottom-[0.45em] align-baseline font-mono text-[11px] text-muted" aria-hidden="true">
                  {count}
                </sup>
              );
            const described = count === null ? name : `${name}, ${t("rayonCount", { count })}`;
            if (count === 0 && !current)
              return (
                <li key={key} className="shrink-0">
                  {/* Nowhere to go: plain text, read with its 0 (an `aria-label` on a role-less span is
                      dropped by screen readers; review 06-02 round 2). */}
                  <span className={cn(tab, "cursor-default text-line-strong")}>
                    {label}
                    <span className="sr-only">, {t("rayonCount", { count })}</span>
                  </span>
                </li>
              );
            return (
              <li key={key} className="shrink-0">
                <Link
                  href={searchAddressHref({ ...address, rayon })}
                  aria-current={current ? "page" : undefined}
                  aria-label={described}
                  className={cn(
                    tab,
                    focusRing,
                    // The current one's line lies on the band's border (never a negative bottom: the strip would clip it).
                    current
                      ? "font-medium text-ink after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-ink"
                      : "text-ink-2 hover:text-ink",
                  )}
                >
                  {label}
                  {sup}
                </Link>
              </li>
            );
          })}
        </ul>
      </ScrollArea>
    </nav>
  );
}
