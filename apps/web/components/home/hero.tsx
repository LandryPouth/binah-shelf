import type { HomeBook } from "@binah/openapi-client";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { searchHref } from "@/lib/home";
import { HeroSearch } from "./hero-search";
import { HeroShelf } from "./hero-shelf";

/** The board's suggestion chips; « En anglais » is left out on a phone, as on the board. */
const CHIPS = ["school", "cameroon", "selfHelp", "comics", "english"] as const;

/**
 * The hero of boards Main and Accueil-mobile: eyebrow, title, sentence, the page's own
 * search (`HeroSearch`, with the live results) and its chips, then the shelf of books in
 * stock.
 */
export function Hero({ shelf, failed }: { shelf: HomeBook[] | null; failed: boolean }) {
  const t = useTranslations("home.hero");
  const tNav = useTranslations("nav");
  const tLive = useTranslations("liveSearch");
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
            <HeroSearch
              labels={{
                title: tNav("search"),
                label: t("searchLabel"),
                placeholder: t("placeholder"),
                submit: t("submit"),
                submitLabel: tNav("search"),
                clearLabel: tNav("searchClear"),
                closeLabel: tNav("searchClose"),
                hint: tLive("hint"),
              }}
            />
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
