import type { BookCondition, BookPage } from "@binah/openapi-client";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { conditionTone } from "@/components/catalog/listing-card";

/** The condition as a small pill. */
export function ConditionTag({ condition, className }: { condition: BookCondition; className?: string }) {
  const t = useTranslations("book");
  return (
    <span className={cn("rounded-full px-2.5 py-0.5 text-sm whitespace-nowrap", conditionTone(condition), className)}>
      {t(`conditions.${condition satisfies BookCondition}`)}
    </span>
  );
}

/** A language's French name: from the messages for the usual ones, else the browser's own list. */
export function useLanguageName() {
  const t = useTranslations("search.filters");
  return (code: string) => {
    if (t.has(`languages.${code}`)) return t(`languages.${code}`);
    const name = new Intl.DisplayNames(["fr"], { type: "language" }).of(code) ?? code;
    return name.charAt(0).toUpperCase() + name.slice(1);
  };
}

type Detail = { key: string; label: string; value: string; mono?: boolean };

/**
 * The edition's details (story 04-09: the one edition of every offer, else none), one row per
 * value it has: never a placeholder for a missing one. The language is a tag of the header.
 */
function useDetails(book: BookPage): Detail[] {
  const t = useTranslations("book");
  const rows: (Detail | null)[] = [
    book.publisher ? { key: "publisher", label: t("details.publisher"), value: book.publisher } : null,
    book.publishedYear !== null ? { key: "year", label: t("details.year"), value: String(book.publishedYear) } : null,
    book.format ? { key: "format", label: t("details.format"), value: t(`formats.${book.format}`) } : null,
    book.pages !== null ? { key: "pages", label: t("details.pages"), value: String(book.pages) } : null,
    book.isbn ? { key: "isbn", label: t("details.isbn"), value: book.isbn, mono: true } : null,
  ];
  return rows.filter((row): row is Detail => row !== null);
}

/** Whether the page has an edition's details to list (story 04-09: none when the offers are of several editions). */
export function hasDetails(book: BookPage): boolean {
  return book.publisher !== null || book.publishedYear !== null || book.format !== null || book.pages !== null || book.isbn !== null;
}

/** « Emmanuelle Collas · Broché · 2020 », the phone's « Le livre » row. */
export function useDetailsTeaser(book: BookPage): string {
  return useDetails(book)
    .filter((d) => d.key !== "isbn" && d.key !== "pages")
    .map((d) => d.value)
    .join(" · ");
}

/**
 * The edition's details of boards Livre and Livre-mobile (Éditeur, Année, Format, Pages, ISBN):
 * `rows` under the cover on a computer (a heavy rule on top), `list` the lines of the phone's
 * « Le livre » drawer.
 */
export function BookDetailsList({ book, layout }: { book: BookPage; layout: "rows" | "list" }) {
  const t = useTranslations("book");
  const details = useDetails(book);
  if (layout === "rows") {
    return (
      <dl aria-label={t("details.label")} data-slot="book-details" className="border-t-2 border-ink">
        {details.map((d) => (
          <div key={d.key} className="grid grid-cols-[96px_minmax(0,1fr)] gap-4 border-b border-line py-3 text-[14.5px]">
            <dt className="pt-0.5 font-mono text-[12.5px] text-muted">{d.label}</dt>
            <dd className={cn("text-ink", d.mono && "font-mono text-[13px]")}>{d.value}</dd>
          </div>
        ))}
      </dl>
    );
  }
  return (
    <dl aria-label={t("details.label")} data-slot="book-details">
      {details.map((d) => (
        <div key={d.key} className="flex items-baseline justify-between gap-4 border-b border-line py-3 text-sm">
          <dt className="text-muted">{d.label}</dt>
          <dd className={cn("text-right text-ink", d.mono && "font-mono text-[13px]")}>{d.value}</dd>
        </div>
      ))}
    </dl>
  );
}
