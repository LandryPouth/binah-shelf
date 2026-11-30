import type { HomeBook } from "@binah/openapi-client";
import { SEARCH_RULES } from "@binah/shared";
import { buttonVariants } from "@binah/ui/components/button";
import { SearchIcon } from "@binah/ui/components/nav-icons";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { searchHref } from "@/lib/home";
import { routes } from "@/lib/navigation";
import { HeroShelf } from "./hero-shelf";

/** The board's suggestion chips; « En anglais » is left out on a phone, as on the board. */
const CHIPS = ["school", "cameroon", "selfHelp", "comics", "english"] as const;

/**
 * The hero of boards Main and Accueil-mobile: eyebrow, title, sentence, the page's own
 * search (`data-hero-search`: the bar's search waits until this one has gone under the
 * bar, epic 01) and its chips, then the shelf of books in stock. A plain GET form: it
 * works without JavaScript.
 */
export function Hero({ shelf, failed }: { shelf: HomeBook[] | null; failed: boolean }) {
  const t = useTranslations("home.hero");
  return (
    <section aria-labelledby="accueil-titre" className="relative isolate">
      {/* The lamp behind the hero, clipped to the page's width (gutters included) so it never widens the page. */}
      <div aria-hidden="true" className="pointer-events-none absolute -inset-x-[18px] -top-24 bottom-0 -z-10 overflow-hidden desktop:-inset-x-10">
        <div className="absolute top-1/2 left-3/4 size-[640px] -translate-1/2 rounded-full bg-radial from-illustration-rose/35 via-illustration-indigo/15 to-transparent to-70% desktop:size-[860px]" />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-[22px] desktop:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)] desktop:items-end desktop:gap-16">
        <div>
          <span className="inline-flex h-[34px] items-center gap-2 rounded-full px-3.5 text-[13px] font-medium text-ink-2 glass">
            <span aria-hidden="true" className="size-[7px] rounded-full bg-accent" />
            {t("eyebrow")}
          </span>
          <h1
            id="accueil-titre"
            className="mt-[22px] font-serif text-[54px] leading-[0.9] font-normal tracking-[-0.025em] text-ink desktop:text-[clamp(54px,7.2vw,112px)]"
          >
            {t.rich("title", { em: (chunks) => <em className="text-accent">{chunks}</em> })}
          </h1>
        </div>
        <div className="desktop:pb-2.5">
          <p className="max-w-[470px] text-[17px] leading-[1.55] text-ink-2">{t("lede")}</p>
          <search className="mt-[26px] block">
          <form
            action={routes.search}
            method="get"
            data-hero-search=""
            className="flex h-16 items-center gap-3 rounded-full py-2 pr-2 pl-[22px] glass focus-within:ring-2 focus-within:ring-accent"
          >
            <SearchIcon size={20} className="shrink-0 text-ink" />
            <label htmlFor="hero-q" className="sr-only">
              {t("searchLabel")}
            </label>
            <input
              id="hero-q"
              name="q"
              type="search"
              required
              maxLength={SEARCH_RULES.queryMax}
              placeholder={t("placeholder")}
              className="min-w-0 flex-1 border-0 bg-transparent text-[15.5px] text-ink outline-none placeholder:text-muted"
            />
            <button type="submit" className={buttonVariants({ className: "h-12 rounded-full px-5 text-[14.5px]" })}>
              {t("submit")}
            </button>
          </form>
          </search>
          <nav aria-label={t("chipsLabel")} className="mt-4 flex flex-wrap gap-2">
            {CHIPS.map((chip) => (
              <Link
                key={chip}
                href={searchHref(t(`chips.${chip}.query`))}
                className={cn(
                  "inline-flex min-h-11 items-center rounded-full bg-surface px-3.5 text-[13.5px] text-ink-2 no-underline shadow-line hover:text-ink desktop:min-h-9",
                  chip === "english" && "hidden desktop:inline-flex",
                  focusRing,
                )}
              >
                {t(`chips.${chip}.label`)}
              </Link>
            ))}
          </nav>
        </div>
      </div>
      <HeroShelf books={shelf} failed={failed} />
    </section>
  );
}
