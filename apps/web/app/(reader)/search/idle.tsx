import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { RecentSearches } from "@/components/search/recent-searches";
import { ClientMessages } from "@/components/shell/client-messages";
import { searchHref } from "@/lib/search";

/**
 * The board's three rows of suggestions (Recherche-mobile, idle part), each opening its
 * search; the labels and queries are in `search.idle.chips`. Only the chips a plain text
 * search answers: the board's filter chips (« Moins de 3 000 F », « Près de Bastos »,
 * « Occasion très bon état », « Livres en anglais ») wait for story 06-02's filters, so
 * no chip leads to a search that cannot read it.
 */
const ROWS = [
  ["school", "cameroon", "goncourt"],
  ["comics", "shortNovels", "poetry"],
  ["selfHelp", "mongoBeti", "tleC"],
] as const;

/**
 * `/search` before a query (story 06-05, board Recherche-mobile, idle part): « Chercher »,
 * the hint, the suggestion chips, and « Récentes », the last searches of this browser. On a
 * phone the chips run in three rows that scroll sideways, the middle one shifted left as on
 * the board; on a computer they wrap, in the results' place. The board's « Ce qu'on cherche à
 * Yaoundé » is not shown: there are no search statistics yet (no invented data).
 */
export function SearchIdle() {
  const t = useTranslations("search.idle");
  const tLive = useTranslations("liveSearch");
  return (
    <section aria-labelledby="chercher-titre" className="mx-auto w-full max-w-6xl">
      <header className="pt-6 desktop:pt-4">
        <h1 id="chercher-titre" className="font-serif text-[58px] leading-[0.9] font-normal tracking-[-0.02em] text-ink desktop:text-7xl">
          {t("title")}
        </h1>
        <p className="mt-2.5 max-w-[280px] text-sm text-muted desktop:max-w-none desktop:text-base">{tLive("hint")}</p>
      </header>
      <nav
        aria-label={t("suggestions")}
        className="-mx-[18px] mt-[22px] flex flex-col gap-2.5 desktop:mx-0 desktop:mt-8 desktop:flex-row desktop:flex-wrap desktop:gap-2"
      >
        {ROWS.map((row, index) => (
          <ul
            key={row[0]}
            className={cn(
              "flex gap-2 overflow-x-auto px-[18px] [scrollbar-width:none] desktop:contents",
              // The board's middle row starts further left, so the rows do not line up (nothing cut off).
              index === 1 && "pl-2",
            )}
          >
            {row.map((chip) => (
              <li key={chip} className="shrink-0">
                <Link
                  href={searchHref(t(`chips.${chip}.query`))}
                  className={cn(
                    "inline-flex h-11 items-center rounded-full bg-surface px-3.5 text-[13.5px] font-medium whitespace-nowrap text-ink-2 no-underline shadow-line hover:text-ink desktop:h-10",
                    focusRing,
                  )}
                >
                  {t(`chips.${chip}.label`)}
                </Link>
              </li>
            ))}
          </ul>
        ))}
      </nav>
      <ClientMessages segment="search">
        <RecentSearches />
      </ClientMessages>
    </section>
  );
}
