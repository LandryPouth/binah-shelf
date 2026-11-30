import { SEARCH_RULES } from "@binah/shared";
import { buttonVariants } from "@binah/ui/components/button";
import { SearchIcon } from "@binah/ui/components/nav-icons";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { searchHref } from "@/lib/home";
import { routes } from "@/lib/navigation";
import { HeroLamp } from "./hero-lamp";

/** The board's suggestion chips; « En anglais » is left out on a phone, as on the board. */
const CHIPS = ["school", "cameroon", "selfHelp", "comics", "english"] as const;

/**
 * The hero of boards Main and Accueil-mobile: eyebrow, title, sentence, the page's own
 * search (`data-hero-search`: the bar's search waits until this one has gone under the
 * bar, epic 01) and its chips, then the shelf of books in stock (`shelf`: the page streams
 * it in, the hero's words come first). A plain GET form: it works without JavaScript.
 * Motion, as on the board (all `motion-safe:`, still with reduced motion): the lamp wanders
 * and follows the mouse, the eyebrow, title and search rise in (0, 80, 180 ms).
 */
/**
 * On a phone the hero fills the first screen (human's request of 30/11/2026): with the sticky
 * top bar (60 px) and the page frame's top padding (24 px) it makes exactly one screen, the
 * next section starting under the fold. `svh` (the small viewport, browser bars shown) and not
 * `vh`/`dvh`: `100vh` is the tall viewport, so the shelf would sit under the URL bar, and `dvh`
 * would resize the hero as the bar slides away while scrolling. A minimum, not a height: a
 * short phone grows the hero instead of squeezing it. The bottom padding keeps the shelf above
 * the floating dock (68 px + 16 px + the safe area, plus 8 px of air). Desktop keeps the
 * board's layout: it already fits one 1440 × 900 screen.
 */
const FIRST_SCREEN =
  "flex min-h-[calc(100svh-84px)] flex-col pb-[calc(92px+env(safe-area-inset-bottom))] desktop:block desktop:min-h-0 desktop:pb-0";

export function Hero({ shelf }: { shelf: ReactNode }) {
  const t = useTranslations("home.hero");
  return (
    <section aria-labelledby="accueil-titre" className={cn("relative isolate", FIRST_SCREEN)}>
      <HeroLamp />
      <div className="relative z-10 grid grid-cols-[minmax(0,1fr)] gap-4 desktop:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)] desktop:items-end desktop:gap-16">
        <div>
          <span className="inline-flex h-[34px] items-center gap-2 rounded-full px-3.5 text-[13px] font-medium text-ink-2 glass motion-safe:animate-bs-rise">
            <span aria-hidden="true" className="size-[7px] rounded-full bg-accent" />
            {t("eyebrow")}
          </span>
          <h1
            id="accueil-titre"
            className="mt-4 font-serif text-[54px] text-balance desktop:mt-[22px] motion-safe:animate-bs-rise motion-safe:[animation-delay:80ms] leading-[0.9] font-normal tracking-[-0.025em] text-ink desktop:text-[clamp(54px,7.2vw,112px)]"
          >
            {t.rich("title", { em: (chunks) => <em className="text-accent">{chunks}</em> })}
          </h1>
        </div>
        <div className="desktop:pb-2.5 motion-safe:animate-bs-rise motion-safe:[animation-delay:180ms]">
          <p className="max-w-[470px] text-base leading-normal text-ink-2 desktop:text-[17px] desktop:leading-[1.55]">{t("lede")}</p>
          <search className="mt-4 block desktop:mt-[26px]">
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
          {/* On a phone the chips are one row that scrolls sideways, so the shelf's books fit above
              the dock on the first screen (human's request of 30/11/2026); wrapped on desktop. */}
          <nav
            aria-label={t("chipsLabel")}
            className="-mx-[18px] mt-2 flex gap-2 overflow-x-auto px-[18px] py-1 [scrollbar-width:none] desktop:mx-0 desktop:mt-3 desktop:flex-wrap desktop:overflow-visible desktop:px-0 desktop:py-1 [&::-webkit-scrollbar]:hidden"
          >
            {CHIPS.map((chip) => (
              <Link
                key={chip}
                href={searchHref(t(`chips.${chip}.query`))}
                className={cn(
                  "inline-flex min-h-11 shrink-0 items-center rounded-full bg-surface px-3.5 text-[13.5px] text-ink-2 no-underline shadow-line hover:text-ink desktop:min-h-9",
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
      {shelf}
    </section>
  );
}
