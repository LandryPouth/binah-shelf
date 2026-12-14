import type { MyListing } from "@binah/openapi-client";

import { coverStyle } from "@binah/ui/components/book-cover";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { EditionLabel } from "@/components/catalog/edition-label";
import { conditionTone } from "@/components/catalog/listing-card";
import { StockStepper } from "./stock-correction";
import { BookTitle } from "./stock-history";
import { bookRowId } from "./stock-shelf";
import { Link } from "@/i18n/navigation";
import { useFormat } from "@/lib/format";
import { routes, studioHref } from "@/lib/navigation";

/**
 * The columns of `.srow` (board Vendeur-stock): spine or photo, the book, « État », « Prix »,
 * « Stock », « Réservé » (story 05-02). Under 1100 px the price and « Réservé » go; at 700 px and
 * below the condition too.
 */
export const ROW_GRID =
  "grid grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-3 desktop:grid-cols-[30px_minmax(0,1fr)_110px_120px] desktop:gap-5 min-[1101px]:grid-cols-[44px_minmax(0,1fr)_120px_110px_150px_120px]";
const STATE_COLUMN = "hidden desktop:block";
const PRICE_COLUMN = "hidden min-[1101px]:block";
/** « Réservé » shares the price's breakpoint (the board's `.c-res`). */
const RESERVED_COLUMN = PRICE_COLUMN;

/** Stock states that ask the seller's attention (story 05-04): « Stock bas », « Épuisé », written in the accent colour (the board's blue notes). */
const ATTENTION = new Set<MyListing["stockState"]>(["LOW", "SOLD_OUT"]);

/**
 * The « Stock » cell: the − / + stepper of « Corriger un stock » (story 05-01, `StockStepper`);
 * nothing else of the row changes.
 */
export function StockCell({ listing }: { listing: MyListing }) {
  const t = useTranslations("myBooks");
  // A copy the owner removed (story 10-04): its stock stays as it is, read only.
  if (listing.state === "REMOVED")
    return (
      <span data-slot="stock-cell" className="justify-self-end font-mono text-[15px] text-ink tabular-nums desktop:justify-self-start">
        <span aria-hidden="true">{listing.quantity}</span>
        <span className="sr-only">{t("stockNamed", { count: listing.quantity })}</span>
      </span>
    );
  return <StockStepper listing={listing} />;
}

/**
 * « Réservé » (story 05-02): the copies a checkout holds, « n · paiement en cours », else « — ».
 * The API answers the count (`reservedQuantity`); no countdown is shown.
 */
export function ReservedCell({ listing }: { listing: Pick<MyListing, "reservedQuantity"> }) {
  const t = useTranslations("stockHolds");
  const count = listing.reservedQuantity;
  return (
    <span data-slot="reserved-cell" className={cn(RESERVED_COLUMN, "text-[13px] text-muted")}>
      <span aria-hidden="true">{count > 0 ? t("held", { count }) : t("none")}</span>
      <span className="sr-only">{count > 0 ? t("heldNamed", { count }) : t("noneNamed")}</span>
    </span>
  );
}

/** The board's `.sp`: the copy's main photo, else its spine in its generated cover's colour. */
function Spine({ listing }: { listing: MyListing }) {
  // The main photo (story 15-02): the one the seller chose, else the first.
  const main = (listing.photos.find((photo) => photo.isMain) ?? listing.photos[0])?.url;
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
 * line (where it stands, its edition), its condition, price and stock, each cell named for a
 * screen reader (review P3-8). The title opens the book's stock history on the page (story 05-03),
 * whose overlay leads to its edit view; without the page's stock tools, the edit view itself.
 */
export function BookRow({ listing, pendingDraftId = null }: { listing: MyListing; /** Its open change in the studio (story 15-06): « Modifications non publiées », « Reprendre ». */ pendingDraftId?: string | null }) {
  const format = useFormat();
  const t = useTranslations("myBooks");
  const tBook = useTranslations("book");
  const tHolds = useTranslations("stockHolds");
  const tAlerts = useTranslations("stockAlerts");
  // « Stock bas » (story 05-04) in place of « En ligne »: the API's state of the row, never recomputed here.
  const note = listing.stockState === "LOW" ? tAlerts("low") : t(`states.${listing.state}`);
  return (
    // Its id is the target of its spine on the shelf (story 05-05); the margin keeps it clear of the sticky bar.
    // `tabIndex={-1}`: the spine's link moves the keyboard focus here, not only the scroll (review P2-4).
    <li
      id={bookRowId(listing.id)}
      tabIndex={-1}
      data-slot="book-row"
      data-state={listing.state}
      data-stock-state={listing.stockState}
      className={cn(ROW_GRID, "scroll-mt-24 border-b border-line px-1 py-4", focusRing)}
    >
      <Spine listing={listing} />
      <span className="min-w-0">
        {listing.state === "REMOVED" ? (
          // Removed by the owner (story 10-04): the title opens why, with « Nous contacter »; no history, no edit.
          <Link
            href={`${routes.sellerBooks}/${listing.id}`}
            aria-label={t("removed.openNamed", { title: listing.book.title })}
            className={cn("block truncate rounded-sm font-serif text-xl leading-[1.1] text-ink no-underline hover:text-accent-strong", focusRing)}
          >
            {listing.book.title}
          </Link>
        ) : (
          <BookTitle listing={listing} className="block truncate rounded-sm font-serif text-xl leading-[1.1] text-ink no-underline hover:text-accent-strong" />
        )}
        <span
          data-slot="book-note"
          className={cn("block text-[12.5px]", listing.state === "REMOVED" ? "text-danger" : ATTENTION.has(listing.stockState) ? "text-accent-strong" : "text-muted")}
        >
          {note}
          {/* Columns the width hides join the note: the condition on a phone, the price and « Réservé » under 1100 px. */}
          <span className="desktop:hidden"> · {tBook(`conditions.${listing.condition}`)}</span>
          <span className="min-[1101px]:hidden"> · {format.price(listing.priceXaf)}</span>
          {listing.reservedQuantity > 0 && (
            <span data-slot="reserved-note" className="min-[1101px]:hidden">
              {" · "}
              {tHolds("heldShort", { count: listing.reservedQuantity })}
            </span>
          )}
        </span>
        <EditionLabel edition={{ ...listing.edition, isbn: listing.edition.isbn ?? undefined }} className="block truncate text-[12.5px]" />
        {/* A copy the owner removed (story 10-04) never leads to the studio, even with a change left open. */}
        {pendingDraftId && listing.state !== "REMOVED" ? <PendingChange draftId={pendingDraftId} title={listing.book.title} /> : null}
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
        <span aria-hidden="true">{format.price(listing.priceXaf)}</span>
        <span className="sr-only">{t("priceNamed", { price: format.price(listing.priceXaf) })}</span>
      </span>
      <StockCell listing={listing} />
      <ReservedCell listing={listing} />
    </li>
  );
}

/** « Modifications non publiées » on a copy whose change waits in the studio (story 15-06), with « Reprendre ». */
function PendingChange({ draftId, title }: { draftId: string; title: string }) {
  const t = useTranslations("myBooks.drafts");
  return (
    <span data-slot="pending-change" className="block text-[12.5px] text-accent-strong">
      {t("pendingChange")} ·{" "}
      <Link href={studioHref(draftId)} aria-label={t("resumeNamed", { title })} className={cn("rounded-sm text-accent underline-offset-4 hover:underline", focusRing)}>
        {t("resume")}
      </Link>
    </span>
  );
}

/** The table's head (`.srow.hd`). */
export function BookRowsHead() {
  const t = useTranslations("myBooks.columns");
  const tHolds = useTranslations("stockHolds");
  return (
    <div aria-hidden="true" className={cn(ROW_GRID, "border-b-2 border-ink px-1 pb-4 font-mono text-[11.5px] font-medium tracking-[0.05em] text-muted uppercase")}>
      <span />
      <span>{t("book")}</span>
      <span className={STATE_COLUMN}>{t("condition")}</span>
      <span className={PRICE_COLUMN}>{t("price")}</span>
      <span className="justify-self-end desktop:justify-self-start">{t("stock")}</span>
      <span className={RESERVED_COLUMN}>{tHolds("column")}</span>
    </div>
  );
}
