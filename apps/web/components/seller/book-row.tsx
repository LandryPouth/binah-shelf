import type { MyListing } from "@binah/openapi-client";
import { formatXaf } from "@binah/shared";
import { coverStyle } from "@binah/ui/components/book-cover";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { EditionLabel } from "@/components/catalog/edition-label";
import { conditionTone } from "@/components/catalog/listing-card";
import { routes } from "@/lib/navigation";
import { RefusedRowActions } from "./refused-row-actions";

/**
 * The columns of `.srow` (board Vendeur-stock): spine or photo, the book, « État », « Prix »,
 * « Stock ». Under 1100 px the price goes; at 700 px and below the condition too. Epic 05 adds
 * « Réservé » (05-02) as a last column.
 */
export const ROW_GRID =
  "grid grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-3 desktop:grid-cols-[30px_minmax(0,1fr)_110px_120px] desktop:gap-5 min-[1101px]:grid-cols-[44px_minmax(0,1fr)_120px_110px_150px]";
const STATE_COLUMN = "hidden desktop:block";
const PRICE_COLUMN = "hidden min-[1101px]:block";

/** States that ask the seller's attention: written in the accent colour (the board's blue notes). */
const ATTENTION = new Set<MyListing["state"]>(["REFUSED", "WAITING_REVIEW", "SOLD_OUT"]);

/**
 * The « Stock » cell: today the quantity as a plain number (story 04-06). Epic 05 (story 05-01)
 * puts its − / + stepper here; nothing else of the row changes.
 */
export function StockCell({ listing }: { listing: MyListing }) {
  const t = useTranslations("myBooks");
  return (
    <span data-slot="stock-cell" className="justify-self-end font-mono text-[15px] text-ink tabular-nums desktop:justify-self-start">
      <span aria-hidden="true">{listing.quantity}</span>
      <span className="sr-only">{t("stockNamed", { count: listing.quantity })}</span>
    </span>
  );
}

/** The board's `.sp`: the copy's main photo, else its spine in its generated cover's colour. */
function Spine({ listing }: { listing: MyListing }) {
  const main = listing.photos[0]?.url;
  const look = coverStyle(listing.book.title);
  if (main)
    return (
      // A small thumbnail of the seller's own photo: nothing for next/image to gain here.
      // oxlint-disable-next-line nextjs/no-img-element
      <img src={main} alt="" className="h-14 w-full rounded-cover-spine object-cover ring-1 ring-ink/40 ring-inset" />
    );
  return <span aria-hidden="true" className={cn("block h-14 w-5 rounded-check ring-1 ring-ink/40 ring-inset min-[1101px]:ml-3", look.surface)} />;
}

/**
 * One copy in « Mes livres » (story 04-06): its photo or spine, its title in serif and its note
 * line (where it stands, the desk's reason for a refused reference, its edition), its condition,
 * price and stock, each cell named for a screen reader (review P3-8). The title opens its edit
 * view. A refused reference's copy also says how to go on, with « Supprimer » (D1, 05/12).
 */
export function BookRow({ listing }: { listing: MyListing }) {
  const t = useTranslations("myBooks");
  const tBook = useTranslations("book");
  const state = t(`states.${listing.state}`);
  const note = listing.state === "REFUSED" && listing.refusalReason ? t("refusedBecause", { reason: listing.refusalReason }) : state;
  return (
    <li data-slot="book-row" data-state={listing.state} className={cn(ROW_GRID, "border-b border-line px-1 py-4")}>
      <Spine listing={listing} />
      <span className="min-w-0">
        <Link
          href={`${routes.sellerBooks}/${listing.id}`}
          aria-label={t("edit", { title: listing.book.title })}
          className={cn("block truncate rounded-sm font-serif text-xl leading-[1.1] text-ink no-underline hover:text-accent-strong", focusRing)}
        >
          {listing.book.title}
        </Link>
        <span data-slot="book-note" className={cn("block text-[12.5px]", ATTENTION.has(listing.state) ? "text-accent-strong" : "text-muted")}>
          {note}
          {/* Columns the width hides join the note: the condition on a phone, the price under 1100 px. */}
          <span className="desktop:hidden"> · {tBook(`conditions.${listing.condition}`)}</span>
          <span className="min-[1101px]:hidden"> · {formatXaf(listing.priceXaf)}</span>
        </span>
        <EditionLabel edition={{ ...listing.edition, isbn: listing.edition.isbn ?? undefined }} className="block truncate text-[12.5px]" />
        {listing.state === "REFUSED" ? <RefusedRowActions listing={listing} /> : null}
      </span>
      <span data-slot="condition-cell" className={STATE_COLUMN}>
        <span
          aria-hidden="true"
          className={cn("inline-flex h-6 items-center rounded-check px-2.5 text-[11.5px] font-semibold whitespace-nowrap", conditionTone(listing.condition))}
        >
          {tBook(`conditions.${listing.condition}`)}
        </span>
        <span className="sr-only">{t("conditionNamed", { condition: tBook(`conditions.${listing.condition}`) })}</span>
      </span>
      <span data-slot="price-cell" className={cn(PRICE_COLUMN, "font-mono text-[15px] tracking-[-0.02em] whitespace-nowrap text-ink tabular-nums")}>
        <span aria-hidden="true">{formatXaf(listing.priceXaf)}</span>
        <span className="sr-only">{t("priceNamed", { price: formatXaf(listing.priceXaf) })}</span>
      </span>
      <StockCell listing={listing} />
    </li>
  );
}

/** The table's head (`.srow.hd`). */
export function BookRowsHead() {
  const t = useTranslations("myBooks.columns");
  return (
    <div aria-hidden="true" className={cn(ROW_GRID, "border-b-2 border-ink px-1 pb-4 font-mono text-[11.5px] font-medium tracking-[0.05em] text-muted uppercase")}>
      <span />
      <span>{t("book")}</span>
      <span className={STATE_COLUMN}>{t("condition")}</span>
      <span className={PRICE_COLUMN}>{t("price")}</span>
      <span className="justify-self-end desktop:justify-self-start">{t("stock")}</span>
    </div>
  );
}
