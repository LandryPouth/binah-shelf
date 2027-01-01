import type { BookCard, DiscoverData, HomeData } from "@binah/openapi-client";
import { BookCover } from "@binah/ui/components/book-cover";
import { SlideRow } from "@binah/ui/components/slide-row";
import { EmptyState } from "@binah/ui/components/states";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@binah/ui/components/tabs";
import { drawnLine } from "@binah/ui/lib/drawn-line";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import type { CSSProperties, ReactNode } from "react";
import { coverPlace, realCoversFirst } from "@/components/catalog/shelf-book";
import { Link } from "@/i18n/navigation";
import { useFormat } from "@/lib/format";
import { realCover } from "@/lib/kept-covers";
import { routes } from "@/lib/navigation";
import { NO_SEARCH_FILTERS, bookHref, searchAddressHref } from "@/lib/search";
import { HomeError } from "./home-error";
import { MoreLink, fullBleed, fullScreen, homeTitle, homeBlock } from "./home-section";
import { TableDrawing } from "./section-drawings";
import { placeholder } from "./placeholder";

type Book = Pick<BookCard, "slug" | "title" | "author" | "photoUrl" | "photoIsCover" | "shopsCount" | "minPriceXaf">;
type Shelf = { key: string; name: string; books: Book[]; more: string };

/** The books on the table. */
const SHOWN = 6;
/** Two rows of two on a phone: what its screen holds. */
const ON_PHONE = 4;
/** A rayon with fewer books waits in the catalogue: a tab must be worth its tap. */
const MIN_BOOKS = 4;

const SECTION = cn(fullBleed, fullScreen, "relative isolate px-(--side) desktop:pb-8");

/**
 * How each book was put down: its height, its tilt, how low it lies. Laid by hand, for a
 * table that looks used; on a phone, two to a row. Full classes, for Tailwind.
 */
const LAID = [
  "[--cover:calc(var(--tall)*0.98)] -rotate-3 desktop:[--cover:calc(var(--tall)*0.94)]",
  "[--cover:calc(var(--tall)*0.86)] rotate-[4deg] mt-6 desktop:mt-[7svh] desktop:[--cover:calc(var(--tall)*0.82)]",
  "[--cover:calc(var(--tall)*0.88)] rotate-[1.5deg] desktop:-mt-5",
  "[--cover:var(--tall)] -rotate-[2.5deg] -mt-2 desktop:mt-[4svh]",
  "max-desktop:hidden rotate-2 desktop:-mt-6 desktop:[--cover:calc(var(--tall)*0.84)]",
  "max-desktop:hidden -rotate-3 desktop:mt-[6svh] desktop:[--cover:calc(var(--tall)*0.92)]",
] as const;
/**
 * The entrance: the books fall in one pile on the middle of the table, then are dealt out to their places, and each price is
 * stamped. `--deal-x`, `--deal-y`: from a book's place back to the pile; two to a row on a phone. Another shelf is dealt
 * at once, without the fall.
 */
const DEALT =
  "[--begin:0.64s] [[data-settled]_&]:[--begin:0s] [--deal-x:calc((0.5-var(--col))*47vw)] [--deal-y:calc((0.5-var(--row))*(var(--tall)+24px))] desktop:[--mid:1.5] wide:[--mid:2.5] desktop:[--deal-x:calc((var(--mid)-var(--at))*(var(--tall)*0.64+clamp(10px,1.6vw,34px)))] desktop:[--deal-y:0px] desktop:portrait:[--deal-x:calc((1-var(--third))*29vw)] desktop:portrait:[--deal-y:calc((0.5-var(--half))*(var(--tall)+56px))]";
/** How each book lies in the pile, in degrees from the way it will lie on the table. */
const PILED = [9, -11, 5, -4, 8, -7] as const;
const TABLE = "[--tall:min(54vw,22.9svh)] desktop:[--tall:min(31vw,calc(52svh-138px),470px)] wide:[--tall:min(23.5vw,calc(52svh-138px),470px)] mx-[calc(50%-50vw)] mt-6 grid grid-cols-2 items-center justify-items-center gap-y-6 px-3 desktop:mt-[4svh] desktop:flex desktop:justify-center desktop:gap-[clamp(10px,1.6vw,34px)] desktop:px-0 desktop:portrait:[--tall:min(37vw,24svh)] desktop:portrait:grid desktop:portrait:grid-cols-3 desktop:portrait:gap-x-0 desktop:portrait:gap-y-14 desktop:portrait:px-[6vw]";

/**
 * What to read next, as on a bookseller's table: the covers put down any old how, each with its price on a
 * round sticker. One table per wish: the most wanted books, the newest, then each rayon with enough of
 * them. Without the shelves (`discover` down), the newest copies alone; nothing in stock: the
 * invitation to bookshops; both calls down: the error state. `compared`: the book of the price comparison
 * right below, left out of the first shelf when others fill it, so the same cover never shows twice in a row.
 */
export function Picks({ discover, arrivals, compared }: { discover: DiscoverData | null; arrivals: HomeData["arrivals"] | null; compared?: string }) {
  const t = useTranslations("home.picks");
  const tRayon = useTranslations("search.filters");
  const tEmpty = useTranslations("home.arrivals.empty");
  if (!discover && !arrivals)
    return (
      <section {...homeBlock} aria-labelledby="a-lire" className={SECTION}>
        <HomeError titleId="a-lire" />
      </section>
    );
  const popular = discover?.popular ?? [];
  const others = popular.filter(({ slug }) => slug !== compared);
  const all: Shelf[] = [
    { key: "popular", name: t("popular"), books: others.length >= SHOWN ? others : popular, more: routes.search },
    { key: "new", name: t("new"), books: arrivals?.items ?? [], more: routes.search },
    ...(discover?.rayons ?? []).map(({ rayon, books }) => ({
      key: rayon,
      name: tRayon(`rayonChips.${rayon}`),
      books,
      more: searchAddressHref({ ...NO_SEARCH_FILTERS, q: null, rayon }),
    })),
  ];
  const stocked = all.filter(({ books }) => books.length > 0);
  const shelves = stocked.filter(({ books }) => books.length >= MIN_BOOKS);
  // A young catalogue: no shelf is full enough, the first one with a book stands alone.
  if (shelves.length === 0 && stocked[0]) shelves.push(stocked[0]);
  if (shelves.length === 0)
    return (
      <section {...homeBlock} aria-labelledby="a-lire" className={SECTION}>
        <EmptyState
          linkAs={Link}
          label={tEmpty("label")}
          title={<span id="a-lire">{tEmpty("title")}</span>}
          description={tEmpty("description")}
          actions={[{ href: routes.sell, label: tEmpty("action"), variant: "accent" }]}
        />
      </section>
    );
  return (
    <section {...homeBlock} aria-labelledby="a-lire" className={SECTION}>
      <div className="absolute inset-0 -z-10">
        <TableDrawing />
      </div>
      <PicksTitle>{t("title")}</PicksTitle>
      <Tabs defaultValue={shelves[0]!.key} className="mt-4 gap-0 desktop:items-center">
        {shelves.length > 1 ? (
          <SlideRow edge="screen" className="-mx-[18px] [--side:10px] desktop:-mx-2 desktop:[--side:0px]">
            <TabsList variant="line" aria-label={t("shelves")} className="h-auto justify-start gap-3 rounded-none bg-transparent p-0">
              {shelves.map(({ key, name }) => (
                <TabsTrigger
                  key={key}
                  value={key}
                  className="group/link h-11 flex-none rounded-full border-0 px-2 text-base focus-visible:ring-inset font-normal text-muted after:hidden hover:text-ink data-[state=active]:text-ink"
                >
                  <span className={cn(drawnLine, "group-data-[state=active]/link:bg-[length:100%_1px]")}>{name}</span>
                </TabsTrigger>
              ))}
            </TabsList>
          </SlideRow>
        ) : null}
        {shelves.map((shelf) => (
          <TabsContent key={shelf.key} value={shelf.key} tabIndex={-1} className="w-full text-base">
            <ShelfBooks shelf={shelf} />
          </TabsContent>
        ))}
      </Tabs>
    </section>
  );
}

function ShelfBooks({ shelf }: { shelf: Shelf }) {
  const t = useTranslations("home.picks");
  // Only books whose cover we have, as long as they fill a table: a drawn cover sells nothing. A young shelf keeps all of its books.
  const covered = shelf.books.filter((book) => realCover(book));
  const books = (covered.length >= MIN_BOOKS ? covered : [...shelf.books].sort(realCoversFirst)).slice(0, SHOWN);
  return (
    <>
      <ul aria-label={t("shelf", { shelf: shelf.name })} className={TABLE}>
        {books.map((book, index) => (
          <li
            key={book.slug}
            className={cn(
              "relative hover:z-10 focus-within:z-10 motion-safe:animate-bs-deal",
              DEALT,
              // The others make room for the one picked up.
              "transition-[translate] duration-300 ease-(--ease-spring) motion-safe:desktop:[li:hover~&]:translate-x-2 motion-safe:desktop:has-[~li:hover]:-translate-x-2",
              index >= ON_PHONE && "max-desktop:hidden",
              index >= SHOWN - 2 && "desktop:max-wide:landscape:hidden",
            )}
            style={
              {
                "--at": index,
                "--col": index % 2,
                "--row": Math.floor(index / 2),
                // Three to a row on a tablet held upright.
                "--third": index % 3,
                "--half": Math.floor(index / 3),
                "--deal-turn": `${PILED[index]}deg`,
                animationDelay: `calc(var(--begin) + ${index * 60}ms)`,
              } as CSSProperties
            }
          >
            <div className="motion-safe:animate-bs-pile [[data-settled]_&]:animate-none">
              <LaidBook book={book} laid={LAID[index]!} index={index} end={index === 0 ? "first" : index === books.length - 1 ? "last" : undefined} />
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-7 flex justify-center desktop:mt-[clamp(100px,14svh,136px)] desktop:portrait:mt-16">
        <MoreLink href={shelf.more}>{shelf.more === routes.search ? t("catalogue") : t("rayon", { shelf: shelf.name })}</MoreLink>
      </div>
    </>
  );
}

/**
 * A book on the table, its cover whole and clear of the next one, so that the longest title reads. Under the mouse it is picked up: it straightens and comes forward.
 * Without a real cover, the drawn one and never the copy's photo: a cover must say its title here.
 */
function LaidBook({ book, laid, index, end }: { book: Book; laid: string; index: number; end?: "first" | "last" }) {
  const format = useFormat();
  const t = useTranslations("home.picks");
  const real = realCover(book);
  const price = format.price(book.minPriceXaf);
  return (
    <Link
      href={bookHref(book.slug)}
      aria-label={`${book.title}, ${book.author}, ${book.shopsCount > 1 ? t("priceFrom", { price }) : price}`}
      className={cn(
        "group/book relative isolate block rounded-sm no-underline transition-[rotate,scale,translate] duration-300 ease-(--ease-spring) motion-safe:hover:-translate-y-2 motion-safe:hover:scale-[1.06] motion-safe:hover:rotate-0 motion-safe:focus-visible:rotate-0",
        laid,
        focusRing,
      )}
    >
      {real ? (
        <img src={real} alt="" loading="lazy" className="block aspect-[auto_2/3] h-(--cover) w-auto max-w-none rounded-l-cover-spine rounded-r-cover bg-mist shadow-cover" />
      ) : (
        <BookCover title={book.title} author={book.author} className={coverPlace} />
      )}
      <span aria-hidden="true" style={{ animationDelay: `calc(var(--begin) + ${0.6 + index * 0.08}s)` }} className="motion-safe:animate-bs-stamp absolute -bottom-6 -left-3 z-10 grid size-[74px] -rotate-[8deg] place-content-center rounded-full bg-illustration-ochre text-center leading-none text-ink before:absolute before:inset-1.5 before:rounded-full before:border before:border-dashed before:border-ink/30 desktop:-bottom-9 desktop:-left-6 desktop:size-[88px]">
        {book.shopsCount > 1 ? <span className="text-xs desktop:text-[13px]">{t("from")}</span> : null}
        <span className="font-serif text-[23px] leading-[1.05] whitespace-nowrap desktop:text-[29px]">{format.priceDigits(book.minPriceXaf)}</span>
        <span className="text-xs desktop:text-[13px]">{t("unit")}</span>
      </span>
      {/* What the cover may hide or not say, once the book is in hand: clear of the sticker, which hangs under it. */}
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-x-0 top-full hidden flex-col items-center pt-[46px] text-center opacity-0 transition-opacity duration-200 group-hover/book:opacity-100 group-focus-visible/book:opacity-100 desktop:landscape:flex",
          // At an end of the table, a long title runs inwards, never out of the screen.
          end === "first" && "items-start text-left",
          end === "last" && "items-end text-right",
        )}
      >
        <span className="line-clamp-2 w-max max-w-[300px] font-serif text-[21px] leading-tight text-balance text-ink">{book.title}</span>
        <span className="mt-1 line-clamp-1 w-max max-w-[300px] text-sm text-muted">
          {book.author}
          {book.shopsCount > 1 ? `, ${t("shops", { count: book.shopsCount })}` : null}
        </span>
      </span>
    </Link>
  );
}

function PicksTitle({ children }: { children: ReactNode }) {
  return (
    <h2 id="a-lire" className={cn("text-center text-ink", homeTitle)}>
      {children}
    </h2>
  );
}

/** While the shelves load: the title's line and the places of the books on the table. */
export function PicksLoading() {
  const t = useTranslations("home");
  return (
    <section {...homeBlock} aria-label={t("loading")} className={SECTION}>
      <div aria-hidden="true" className={cn("mx-auto h-[clamp(38px,4.3vw,60px)] w-4/5 max-w-[560px] rounded-field", placeholder)} />
      <output className={cn(TABLE, "pt-11")}>
        <span className="sr-only">{t("loading")}</span>
        {LAID.map((laid, index) => (
          <div key={index} aria-hidden="true" data-slot="placeholder" className={cn(laid, index >= SHOWN - 2 && "desktop:max-wide:landscape:hidden")}>
            <div className={cn("h-(--cover) rounded-r-cover ring-2 ring-paper", coverPlace, placeholder)} />
          </div>
        ))}
      </output>
    </section>
  );
}
