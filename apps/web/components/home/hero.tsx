import { drawnLine } from "@binah/ui/lib/drawn-line";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { SearchLink } from "@/components/search/search-link";
import { HeroSearch } from "./hero-search";
import { HeroShelf } from "./hero-shelf";
import { HeroWall } from "./hero-wall";

/** The suggestions under the search; a phone keeps the first two, on one line. */
const SUGGESTIONS = ["cameroon", "school", "selfHelp", "comics"] as const;

/**
 * Exactly the screen left under the sticky top bar (60 px on a phone, 70 px above), edge to edge
 * (owner's request of 01/01/2027). `svh`: the screen a phone shows with its URL bar. The minimum
 * only serves a screen too short for the words and a shelf: the hero then grows. The shell drops
 * its top gutter and clips the sides for it (`heroRoom`, reader-shell.tsx).
 */
const FULL_SCREEN =
  "snap-start mx-[calc(50%-50vw)] flex h-[calc(100svh-60px)] min-h-[560px] max-desktop:[@media(max-height:700px)]:min-h-[500px] flex-col desktop:h-[calc(100svh-70px)] desktop:min-h-[570px] xl:min-h-[500px]";

/**
 * The public home's hero: one sentence, one search, and under them the shelf that runs from one
 * edge of the screen to the other. Nothing in it waits for the API. Behind
 * the words, the drawn bookshop (`HeroWall`). Only the books and the light answer the mouse.
 */
export function Hero() {
  const t = useTranslations("home.hero");
  return (
    <section aria-labelledby="accueil-titre" data-slot="home-hero" className={cn("relative isolate", FULL_SCREEN)}>
      <HeroWall />
      {/* From 1280 px the books stand on both sides of the words, which then centre on the whole
          screen; their box lies over the shelf, so only the words themselves take the mouse. */}
      <div className="pointer-events-none relative z-10 flex shrink-0 grow flex-col items-center justify-center px-[18px] py-6 max-desktop:[@media(max-height:700px)]:pt-2 max-desktop:[@media(max-height:700px)]:pb-1 text-center desktop:px-10 xl:pb-[13svh] *:pointer-events-auto">
        <h1
          id="accueil-titre"
          className="max-w-[15ch] font-serif text-[clamp(44px,min(13.4vw,8svh),60px)] max-desktop:[@media(max-height:700px)]:text-[min(38px,11vw)] leading-[0.95] font-normal tracking-[-0.025em] text-balance text-ink desktop:max-w-[18ch] desktop:text-[clamp(56px,min(5vw,9.5svh),88px)]"
        >
          {t("title")}
        </h1>
        <p className="mt-4 max-desktop:[@media(max-height:700px)]:mt-3 max-w-[46ch] text-base max-desktop:[@media(max-height:700px)]:text-[15px] leading-normal text-pretty text-ink-2 desktop:mt-5 desktop:text-lg">{t("lede")}</p>
        <search className="mt-6 max-desktop:[@media(max-height:700px)]:mt-4 block w-full max-w-[640px] text-left desktop:mt-8">
          <HeroSearch labels={{ label: t("searchLabel"), placeholder: t("placeholder"), submit: t("submit") }} />
        </search>
        <nav aria-label={t("chipsLabel")} className="mt-2 flex justify-center max-desktop:[@media(max-height:700px)]:mt-1 max-desktop:[@media(max-height:600px)]:hidden desktop:mt-3">
          {SUGGESTIONS.map((name, index) => (
            <SearchLink
              key={name}
              query={t(`chips.${name}.query`)}
              className={cn(
                // Plain words; on hover a fine line is drawn under them.
                "group/link min-h-11 items-center rounded-full px-3 text-sm whitespace-nowrap text-muted no-underline hover:text-accent-strong",
                index < 2 ? "inline-flex" : "hidden desktop:inline-flex",
                focusRing,
              )}
            >
              <span className={drawnLine}>
                {t(`chips.${name}.label`)}
              </span>
            </SearchLink>
          ))}
        </nav>
      </div>
      <HeroShelf />
    </section>
  );
}
