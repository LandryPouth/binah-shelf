import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useFormat } from "@/lib/format";
import type { PriceComparison } from "@/lib/price-compare";
import { bookHref, listingHref } from "@/lib/search";
import { MoreLink, fullBleed, fullScreen, homeTitle, homeBlock } from "./home-section";

/** The word and the sign between the books: as large as a cover is wide, they make the sentence. */
const SIGN = "flex shrink-0 items-center font-serif leading-none text-accent-deep desktop:h-(--cover)";

/** When each part of the sentence is said (s). */
const SAID = { one: 0, twin: 0.45, or: 0.75, count: 1.1, and: 1.3, other: 1.5 } as const;
/** The cheap copy comes out from behind the dear one: beside it, or above it on a phone. */
const TWIN = "[--twin-x:0px] [--twin-y:calc(var(--cover)*-1-52px)] desktop:[--twin-x:calc(var(--cover)*-0.67-5.2vw-clamp(60px,8vw,126px))] desktop:[--twin-y:0px] motion-safe:animate-bs-twin";

/**
 * Why buy here, without a word of theory: the same money buys one book, or that book and another. The dearest
 * copy on one side; on the other the cheapest copy of the same book, and a real one the difference pays for.
 * It reads like a sentence, left to right (top to bottom on a phone): this, or this and that. The sentence
 * says itself once, as the section arrives: the book stands up, a second copy comes out from behind it, its price rolls
 * down, and what is left turns into another book. Then only the book under the mouse moves.
 */
export function Compare({ comparison }: { comparison: PriceComparison }) {
  const t = useTranslations("home.compare");
  const book = useTranslations("book");
  const format = useFormat();
  const { slug, title, author, cover, offers, other } = comparison;
  const low = offers[0]!;
  const high = offers.at(-1)!;
  const dearest = format.price(high.priceXaf);
  return (
    <section {...homeBlock} data-bar-tone="white" aria-labelledby="comparer" className={cn("overflow-x-clip bg-surface px-(--side) [--cover:clamp(88px,calc(50svh-245px),46vw)] desktop:[--cover:clamp(170px,calc(100svh-480px),min(29vw,520px))]", fullBleed, fullScreen)}>
      <div className="desktop:text-center">
        <h2 id="comparer" className={cn("text-ink", homeTitle)}>
          {t("title", { price: dearest })}
        </h2>
        <p className="mt-3 text-pretty text-ink-2 desktop:mt-4 desktop:text-[16.5px]">
          {t("body")}
        </p>
        <MoreLink href={bookHref(slug)}>{t("more", { count: offers.length })}</MoreLink>
      </div>
      <div className="mt-5 max-desktop:[@media(max-height:700px)]:mt-1 max-desktop:[@media(max-height:700px)]:pb-3.5 flex flex-col desktop:mt-[4svh] desktop:flex-row desktop:justify-center desktop:gap-[3.2vw]">
        <Copy
          after={SAID.one}
          className="relative z-10"
          enters="motion-safe:animate-bs-rise [animation-duration:0.55s]"
          href={listingHref(slug, high.listingId)}
          cover={cover}
          label={`${title}, ${author}`}
          price={dearest}
          from={high.store.name}
          detail={book(`conditions.${high.condition}`)}
          aside
        />
        <span style={{ animationDelay: `${SAID.or}s` }} className={cn(SIGN, "motion-safe:animate-bs-write", "my-1 text-[44px] max-desktop:[@media(max-height:700px)]:my-0 max-desktop:[@media(max-height:700px)]:text-[36px] desktop:text-[clamp(72px,9.5vw,150px)]")}>{t("or")}</span>
        <div className="flex gap-3 desktop:gap-[1.6vw]">
          <Copy after={SAID.twin} enters={TWIN} was={dearest} href={listingHref(slug, low.listingId)} cover={cover} label={`${title}, ${author}`} price={format.price(low.priceXaf)} from={low.store.name} detail={book(`conditions.${low.condition}`)} />
          <span aria-hidden="true" style={{ animationDelay: `${SAID.and}s` }} className={cn(SIGN, "motion-safe:animate-bs-screw", "h-(--cover) text-[44px] desktop:text-[clamp(56px,6vw,96px)]")}>
            +
          </span>
          <Copy after={SAID.other} enters="origin-left motion-safe:animate-bs-open" href={bookHref(other.slug)} cover={other.cover} label={`${other.title}, ${other.author}`} price={format.price(other.priceXaf)} from={other.title} detail={other.author} />
        </div>
      </div>
    </section>
  );
}

type CopyProps = {
  href: string;
  cover: string;
  label: string;
  price: string;
  from: string;
  detail: string;
  /** When it enters (s), and how its cover does. */
  after: number;
  enters: string;
  /** The price it rolls down from. */
  was?: string;
  /** On a phone, its words stand beside it. */
  aside?: boolean;
  className?: string;
};

/** One book of the sentence: its cover whole, its price, and where that price is. */
function Copy({ href, cover, label, price, from, detail, after, enters, was, aside = false, className }: CopyProps) {
  return (
    <Link href={href} aria-label={`${label}, ${price}, ${from}, ${detail}`} className={cn("group/book block rounded-sm text-ink no-underline", aside && "max-desktop:flex max-desktop:items-end max-desktop:gap-4", focusRing, className)}>
      <span style={{ animationDelay: `${after}s` }} className={cn("block w-fit", enters)}>
        <img
          src={cover}
          alt=""
          loading="lazy"
          className="block aspect-[auto_2/3] h-(--cover) w-auto max-w-none rounded-l-cover-spine rounded-r-cover bg-mist shadow-cover transition-[translate] duration-300 ease-(--ease-spring) motion-safe:group-hover/book:-translate-y-2"
        />
      </span>
      <span style={{ animationDelay: `${after + 0.25}s` }} className="mt-3 block motion-safe:animate-bs-fade desktop:mt-6">
        <span className="block font-serif text-[30px] leading-none whitespace-nowrap desktop:text-[clamp(34px,3.6vw,56px)]">{was ? <CountDown from={was} to={price} /> : price}</span>
        <span className="mt-1.5 block max-w-[calc(var(--cover)*0.72)] text-sm leading-snug desktop:mt-2.5 desktop:text-[15px]">
          <span className="block truncate font-medium">{from}</span>
          <span className="block truncate text-muted">{detail}</span>
        </span>
      </span>
    </Link>
  );
}

const isDigit = (char: string | undefined) => char !== undefined && char >= "0" && char <= "9";

/**
 * A price that rolls down from another, figure by figure, like a meter; a price of another length is simply written. At rest
 * it is the plain price. The link around it says the price to a screen reader.
 */
function CountDown({ from, to }: { from: string; to: string }) {
  if (from.length !== to.length) return to;
  return [...to].map((char, index) => {
    const before = from[index];
    if (!isDigit(char) || !isDigit(before) || before === char) return <span key={index}>{char}</span>;
    const step = Number(before) > Number(char) ? -1 : 1;
    const figures = Array.from({ length: Math.abs(Number(before) - Number(char)) + 1 }, (_, place) => Number(before) + place * step);
    return (
      <span key={index} className="relative inline-block [clip-path:inset(-0.06em_-0.2em)]">
        <span className="invisible">{char}</span>
        <span className="absolute inset-x-0 top-0 motion-safe:animate-bs-count" style={{ transform: `translateY(-${((figures.length - 1) * 100) / figures.length}%)`, animationDelay: `${SAID.count}s` }}>
          {figures.map((figure) => (
            <span key={figure} className="flex justify-center">
              {figure}
            </span>
          ))}
        </span>
      </span>
    );
  });
}
