import type { BookPage } from "@binah/openapi-client";
import { formatXaf } from "@binah/shared";
import { EmptyState } from "@binah/ui/components/states";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { eyebrowClass } from "@/components/home/section-head";
import { listingHref, searchHref } from "@/lib/search";
import { ConditionTag } from "./copy-details";
import { EditionLabel } from "@/components/catalog/edition-label";

/** « Bastos, Yaoundé »: a shop's district and city. */
export function useWhere() {
  const t = useTranslations("book");
  const tFilters = useTranslations("search.filters");
  return (store: { district: string; city: NonNullable<BookPage["listing"]>["store"]["city"] }) => t("where", { district: store.district, city: tFilters(`cities.${store.city}`) });
}

/**
 * The last copy (rule P5): the discreet line « Si celui-ci part, N autres boutiques l'ont »,
 * only when another shop has it. The API sends the count only for a last copy.
 */
export function LastCopyLine({ book }: { book: BookPage }) {
  const t = useTranslations("book");
  if (!book.lastCopy || !book.otherShopsCount) return null;
  return (
    <p data-slot="last-copy" className="mt-4 border-l-2 border-accent pl-3.5">
      <span className={cn("block", eyebrowClass)}>{t("lastCopyEyebrow")}</span>
      <span className="mt-1 block text-[15px] text-ink">{t("otherShops", { count: book.otherShopsCount })}</span>
    </p>
  );
}

/**
 * A sold-out copy, said once, quietly, where the price stands. Its shop has none left: « Page 237
 * n'en a plus. ». Its shop still has another copy (rule P5 is per shop): « Cet exemplaire est
 * épuisé. » and that copy, one tap away; no other shop is named.
 */
export function SoldOutLine({ book }: { book: BookPage }) {
  const t = useTranslations("book");
  const shop = book.listing!.store.name;
  const other = book.sameShopCopy;
  return (
    <div data-slot="sold-out" className="mt-4 rounded-field bg-accent-soft px-4 py-3 text-[15px] text-accent-deep">
      <p className="flex items-start gap-2.5">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true" className="mt-0.5 flex-none">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 8v5M12 16h.01" />
        </svg>
        <b className="font-semibold">{other ? t("copySoldOut") : t("shopHasNone", { shop })}</b>
      </p>
      {other ? (
        <Link
          href={listingHref(book.slug, other.listingId)}
          data-slot="same-shop-copy"
          className={cn("mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 pl-[28px] font-medium text-accent-strong underline-offset-4 hover:underline", focusRing)}
        >
          <span>{t("stillHas", { shop })}</span>
          <ConditionTag condition={other.condition} className="text-xs no-underline" />
          <span className="font-mono text-sm">{formatXaf(other.priceXaf)} →</span>
          <EditionLabel edition={other.edition} className="w-full font-normal" />
        </Link>
      ) : null}
    </div>
  );
}

/**
 * Under a sold-out copy (rule P5): the other shops' copies in stock, cheapest first, each
 * opening its own page; none left anywhere, the empty state. Nothing for a copy in stock.
 */
export function OtherCopies({ book }: { book: BookPage }) {
  const t = useTranslations("book");
  const where = useWhere();
  if (!book.otherCopies) return null;
  if (book.otherCopies.length === 0) {
    return (
      <EmptyState
        linkAs={Link}
        className="mt-10"
        label={t("noneLeft.label")}
        title={t("noneLeft.title")}
        description={t("noneLeft.description")}
        actions={[{ href: searchHref(book.author), label: t("noneLeft.action", { author: book.author }), variant: "line" }]}
      />
    );
  }
  return (
    <section aria-labelledby="ailleurs" className="mt-10">
      <p className={eyebrowClass}>{t("elsewhere.eyebrow")}</p>
      <h2 id="ailleurs" className="mt-2 font-serif text-[28px] leading-tight text-ink desktop:text-[34px]">
        {t("elsewhere.title")}
      </h2>
      <ul className="mt-3.5 border-t-2 border-ink">
        {book.otherCopies.map((copy) => (
          <li key={copy.listingId}>
            <Link
              href={listingHref(book.slug, copy.listingId)}
              data-slot="other-copy"
              className={cn(
                "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-1 border-b border-line px-1 py-3.5 text-ink no-underline transition-colors hover:bg-mist/60 desktop:grid-cols-[minmax(0,1fr)_auto_auto]",
                focusRing,
              )}
            >
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-semibold">{copy.store.name}</span>
                <span className="block truncate text-[12.5px] text-muted">{where(copy.store)}</span>
                <EditionLabel edition={copy.edition} className="block truncate text-[12.5px]" />
              </span>
              <ConditionTag condition={copy.condition} className="hidden desktop:inline-block" />
              <span className="text-right">
                <span className="block font-mono text-[15px]">{formatXaf(copy.priceXaf)}</span>
                <ConditionTag condition={copy.condition} className="mt-1 inline-block text-xs desktop:hidden" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
